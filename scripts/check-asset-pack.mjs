import { open, readFile, realpath, stat } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

const imageTypes = /\.(avif|png|jpe?g|webp)$/i
const audioTypes = /\.(mp3|ogg|wav)$/i
const animationStates = new Set(['idle', 'attack', 'hit', 'death'])
const identifier = /^[a-z][a-z0-9_-]*$/
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

function requireValue(condition, message) {
  if (!condition) throw new Error(message)
}

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const isFiniteNumber = value => typeof value === 'number' && Number.isFinite(value)

function pair(value, label) {
  requireValue(Array.isArray(value) && value.length === 2 && value.every(isFiniteNumber), `${label}: expected two finite numbers`)
}

function rectangle(value, label, integers) {
  requireValue(isRecord(value), `${label}: expected {x, y, width, height}`)
  for (const key of ['x', 'y', 'width', 'height']) {
    const number = value[key]
    requireValue(integers ? Number.isSafeInteger(number) && number >= 0 : isFiniteNumber(number), `${label}.${key}: invalid number`)
  }
  requireValue(value.width > 0 && value.height > 0, `${label}: width and height must be positive`)
}

async function sheetSize(file, label) {
  const handle = await open(file, 'r')
  try {
    const bytes = Buffer.alloc(24)
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0)
    requireValue(bytesRead === bytes.length && bytes.subarray(0, 8).equals(pngSignature) &&
      bytes.readUInt32BE(8) === 13 && bytes.toString('ascii', 12, 16) === 'IHDR', `${label}: invalid PNG header`)
    const width = bytes.readUInt32BE(16)
    const height = bytes.readUInt32BE(20)
    requireValue(width > 0 && height > 0, `${label}: invalid sheet size`)
    return { width, height }
  } finally { await handle.close() }
}

export async function readAssetPack(manifestFile) {
  const manifestPath = resolve(manifestFile)
  const root = await realpath(dirname(manifestPath))
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  requireValue(manifest?.version === 1 && isRecord(manifest.entities) &&
    isRecord(manifest.images ?? {}) && isRecord(manifest.audio ?? {}), 'Expected version 1 with an entities object and optional images/audio objects')
  const files = new Map()
  const sizes = new Map()

  async function asset(path, types, label) {
    requireValue(typeof path === 'string' && types.test(path) && !path.includes(':') &&
      path.split('/').every(part => !!part && part !== '.' && part !== '..' && !part.includes('\\')), `${label}: invalid relative asset path or extension`)
    if (files.has(path)) return files.get(path)
    const file = await realpath(resolve(root, path)).catch(() => { throw new Error(`${label}: missing file ${path}`) })
    const location = relative(root, file)
    requireValue(location && location !== '..' && !location.startsWith('..' + sep) && !isAbsolute(location) &&
      (await stat(file)).isFile(), `${label}: asset must be a file inside the pack`)
    files.set(path, file)
    return file
  }

  for (const [group, types] of [['images', imageTypes], ['audio', audioTypes]]) {
    for (const [id, entry] of Object.entries(manifest[group] ?? {})) {
      requireValue(identifier.test(id), `${group}.${id}: invalid identifier`)
      await asset(entry, types, `${group}.${id}`)
    }
  }

  for (const [id, entity] of Object.entries(manifest.entities)) {
    const label = `entities.${id}`
    requireValue(identifier.test(id) && isRecord(entity) && isRecord(entity.animations) &&
      Object.hasOwn(entity.animations, 'idle'), `${label}: expected a valid identifier and at least an idle animation`)
    pair(entity.offset ?? [0, 0], label + '.offset')
    requireValue(isFiniteNumber(entity.scale ?? 1) && (entity.scale ?? 1) > 0, `${label}.scale: expected a positive number`)
    requireValue(Number.isSafeInteger(entity.layer ?? 0), `${label}.layer: expected an integer`)
    rectangle(entity.hitbox, label + '.hitbox', false)
    const file = await asset(entity.sheet, /\.png$/i, label + '.sheet')
    if (!sizes.has(file)) sizes.set(file, await sheetSize(file, label + '.sheet'))
    const size = sizes.get(file)

    for (const [state, animation] of Object.entries(entity.animations)) {
      const animationLabel = `${label}.animations.${state}`
      requireValue(animationStates.has(state) && isRecord(animation) &&
        Array.isArray(animation.frames) && animation.frames.length > 0 &&
        (!Object.hasOwn(animation, 'loop') || typeof animation.loop === 'boolean'), `${animationLabel}: invalid animation`)
      if (animation.sound !== undefined) requireValue(typeof animation.sound === 'string' &&
        Object.hasOwn(manifest.audio ?? {}, animation.sound), `${animationLabel}.sound: unknown audio identifier`)
      for (const [index, frame] of animation.frames.entries()) {
        const key = `${animationLabel}.frames[${index}]`
        rectangle(frame, key, true)
        requireValue(Number.isSafeInteger(frame.ms) && frame.ms > 0, `${key}.ms: expected a positive integer`)
        requireValue(frame.x + frame.width <= size.width && frame.y + frame.height <= size.height,
          `${key}: frame is outside the ${size.width}×${size.height} sheet`)
      }
    }
  }

  return { manifest, files }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const path = process.argv[2]
  if (!path) {
    console.error('Usage: npm run assets:check -- path/to/manifest.json')
    process.exitCode = 1
  } else {
    try {
      const { manifest, files } = await readAssetPack(path)
      console.log(`Asset pack valid: ${Object.keys(manifest.entities).length} entities, ${files.size} files.`)
    } catch (error) {
      console.error(error.message)
      process.exitCode = 1
    }
  }
}
