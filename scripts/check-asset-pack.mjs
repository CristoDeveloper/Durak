import { open, readFile, realpath, stat } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { pngSize, requireAsset, validateFrameBounds, validateManifest } from '../lib/asset-pack.ts'

export async function readAssetPack(manifestFile) {
  const path = resolve(manifestFile)
  const root = await realpath(dirname(path))
  const { manifest, files: references } = validateManifest(JSON.parse(await readFile(path, 'utf8')))
  const files = new Map()
  for (const reference of references) {
    const file = await realpath(resolve(root, reference)).catch(() => { throw new Error('Missing file ' + reference) })
    const location = relative(root, file)
    requireAsset(location && location !== '..' && !location.startsWith('..' + sep) && !isAbsolute(location) &&
      (await stat(file)).isFile(), reference + ': asset must be a file inside the pack')
    files.set(reference, file)
  }
  const sizes = new Map()
  for (const { sheet } of Object.values(manifest.entities)) {
    if (!sheet || sizes.has(sheet)) continue
    const handle = await open(files.get(sheet), 'r')
    try {
      const bytes = Buffer.alloc(24)
      const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0)
      sizes.set(sheet, pngSize(bytes.subarray(0, bytesRead), sheet))
    } finally { await handle.close() }
  }
  validateFrameBounds(manifest, sizes)
  return { manifest, files }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const path = process.argv[2]
    requireAsset(path, 'Usage: npm run assets:check -- path/to/manifest.json')
    const { manifest, files } = await readAssetPack(path)
    console.log('Asset pack valid: ' + Object.keys(manifest.entities).length + ' entities, ' + files.size + ' files.')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
