import { isAssetPath, pngSize, requireAsset, validateFrameBounds, validateManifest, type AssetAnimation, type AssetManifest } from './asset-pack'

const MiB = 1024 * 1024
const defaultPack = 'original'
const mime: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif',
  ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav',
}
type StoredPack = { id: string; label: string; manifest: AssetManifest; files: Record<string, Blob> }
export type PackChoice = Pick<StoredPack, 'id' | 'label'>
export type LoadedPack = {
  id: string
  manifest: AssetManifest
  images: Map<string, HTMLImageElement>
  urls: Map<string, string>
  dispose: () => void
}

export async function unpackZip(file: Blob, label: string): Promise<StoredPack> {
  requireAsset(file.size > 0 && file.size <= 32 * MiB, 'Choose a ZIP file of at most 32 MiB.')
  const { unzipSync } = await import('fflate')
  let total = 0
  const seen = new Set<string>()
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter(entry) {
    const path = entry.name
    requireAsset(isAssetPath(path.endsWith('/') ? path.slice(0, -1) : path), 'ZIP contains an invalid entry path')
    if (path.endsWith('/') || path.startsWith('__MACOSX/') || /(?:^|\/)(?:\.DS_Store|Thumbs\.db)$/i.test(path)) return false
    requireAsset(!seen.has(path.toLowerCase()) && seen.size < 256, 'ZIP contains duplicate paths or more than 256 files')
    seen.add(path.toLowerCase())
    // Extract only supported media and manifests, never executable or arbitrary entries.
    if (!/(^|\/)manifest\.json$/.test(path) && !Object.hasOwn(mime, path.split('.').at(-1)!.toLowerCase())) return false
    total += entry.originalSize
    requireAsset(entry.originalSize > 0 && entry.originalSize <= 16 * MiB && total <= 64 * MiB,
      'ZIP contains an empty asset or exceeds the 16 MiB per file or 64 MiB total limit.')
    return true
  } })
  const manifests = Object.keys(entries).filter(path => /^(?:[^/]+\/)?manifest\.json$/.test(path))
  requireAsset(manifests.length === 1, 'ZIP needs one manifest.json at the root or in a single top-level folder.')
  const path = manifests[0]
  const root = path.slice(0, -'manifest.json'.length)
  requireAsset(entries[path].byteLength <= MiB, 'manifest.json is larger than 1 MiB.')
  const { manifest, files: references } = validateManifest(JSON.parse(new TextDecoder().decode(entries[path])))
  const files: Record<string, Blob> = Object.create(null)
  const sizes = new Map<string, ReturnType<typeof pngSize>>()
  for (const reference of references) {
    const data = Object.hasOwn(entries, root + reference) ? entries[root + reference] : undefined
    requireAsset(data?.length, 'Missing file ' + reference)
    const type = mime[reference.split('.').at(-1)!.toLowerCase()]
    if (type === 'image/png') {
      const size = pngSize(data, reference)
      requireAsset(size.width <= 4096 && size.height <= 4096, reference + ': images must fit within 4096×4096')
      sizes.set(reference, size)
    }
    files[reference] = new Blob([Uint8Array.from(data).buffer], { type })
  }
  validateFrameBounds(manifest, sizes)
  return { id: crypto.randomUUID(), label: manifest.name ?? manifest.game?.name ?? label, manifest, files }
}

export async function loadPack(pack: StoredPack): Promise<LoadedPack> {
  const urls = new Map<string, string>()
  const images = new Map<string, HTMLImageElement>()
  const dispose = () => { for (const url of urls.values()) URL.revokeObjectURL(url) }
  try {
    let pixels = 0
    for (const [file, blob] of Object.entries(pack.files)) {
      const url = URL.createObjectURL(blob)
      urls.set(file, url)
      if (!blob.type.startsWith('image/')) continue
      const image = new Image()
      image.src = url
      await image.decode().catch(() => { throw new Error(file + ': browser could not decode the image') })
      pixels += image.naturalWidth * image.naturalHeight
      requireAsset(image.naturalWidth <= 4096 && image.naturalHeight <= 4096 && pixels <= 24 * 1024 * 1024,
        'The pack exceeds the image dimensions or total pixel budget.')
      images.set(file, image)
    }
    return { id: pack.id, manifest: pack.manifest, images, urls, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}

function openPacks(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('briar-asset-packs', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('packs', { keyPath: 'id' })
      request.result.createObjectStore('settings')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function transaction<T>(stores: string[], mode: IDBTransactionMode, work: (transaction: IDBTransaction) => IDBRequest<T>) {
  const db = await openPacks()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(stores, mode)
      const request = work(tx)
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = tx.onerror = () => reject(tx.error ?? request.error)
    })
  } finally { db.close() }
}

export async function savedPacks() {
  const [records, selection] = await Promise.all([
    transaction<StoredPack[]>(['packs'], 'readonly', tx => tx.objectStore('packs').getAll()),
    transaction<string | undefined>(['settings'], 'readonly', tx => tx.objectStore('settings').get('selected')),
  ])
  return { choices: records.map(({ id, label }) => ({ id, label })), selection: records.find(pack => pack.id === selection) }
}

export function getPack(id: string) {
  return transaction<StoredPack | undefined>(['packs'], 'readonly', tx => tx.objectStore('packs').get(id))
}

export async function savedGameArt() {
  const id = await transaction<string | undefined>(['settings'], 'readonly', tx => tx.objectStore('settings').get('selected'))
  if (!id || id === defaultPack) return
  const pack = await getPack(id)
  if (!pack) return
  const logo = pack.manifest.game?.logo
  const cover = pack.manifest.images?.cover
  return { name: pack.manifest.game?.name, logo: logo ? pack.files[logo] : undefined, cover: cover ? pack.files[cover] : undefined }
}

export function persistPack(pack: StoredPack) {
  return transaction(['packs', 'settings'], 'readwrite', tx => {
    tx.objectStore('packs').put(pack)
    return tx.objectStore('settings').put(pack.id, 'selected')
  })
}

export function selectPack(id: string | null) {
  return transaction(['settings'], 'readwrite', tx => tx.objectStore('settings').put(id ?? defaultPack, 'selected'))
}

export function duration(animation: AssetAnimation) {
  return animation.frames.reduce((total, frame) => total + frame.ms, 0)
}

export function frameAt(animation: AssetAnimation, elapsed: number, loop: boolean) {
  let t = Math.max(0, elapsed)
  if (loop) t %= duration(animation)
  for (const frame of animation.frames) {
    if (t < frame.ms) return frame
    t -= frame.ms
  }
  return animation.frames.at(-1)!
}
