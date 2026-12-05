export type AnimationState = 'idle' | 'attack' | 'hit' | 'death'
export type Rect = { x: number; y: number; width: number; height: number }
export type AssetFrame = Rect & { ms: number }
export type AssetAnimation = { frames: AssetFrame[]; loop?: boolean; sound?: string }
export type AssetEntity = {
  name?: string; description?: string; sheet?: string; offset?: [number, number]; scale?: number; layer?: number
  hitbox?: Rect; animations?: Partial<Record<AnimationState, AssetAnimation>>
}
export type AssetManifest = {
  version: 1; name?: string; game?: { name?: string; logo?: string }
  entities: Record<string, AssetEntity>; images?: Record<string, string>; audio?: Record<string, string>
}

const imageTypes = /\.(avif|png|jpe?g|webp)$/i
const audioTypes = /\.(mp3|ogg|wav)$/i
const states = new Set(['idle', 'attack', 'hit', 'death'])
const identifier = /^[a-z][a-z0-9_-]*$/
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10]

export function requireAsset(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

export function isAssetPath(path: unknown): path is string {
  return typeof path === 'string' && path.length <= 240 &&
    path.split('/').every(part => !!part && part !== '.' && part !== '..' && !/[:\\\x00-\x1f]/.test(part))
}

function optionalText(value: unknown, max: number, label: string) {
  requireAsset(value === undefined || (typeof value === 'string' && !!value.trim() && value.length <= max), `${label}: expected non-empty text of at most ${max} characters`)
}

function rectangle(value: unknown, label: string, integers: boolean): asserts value is Rect {
  requireAsset(isRecord(value), `${label}: expected {x, y, width, height}`)
  for (const key of ['x', 'y', 'width', 'height']) {
    const number = value[key]
    requireAsset(finite(number) && (!integers || (Number.isSafeInteger(number) && number >= 0)), `${label}.${key}: invalid number`)
  }
  requireAsset((value.width as number) > 0 && (value.height as number) > 0, `${label}: width and height must be positive`)
}

// Paths and frame metadata are shared by the Windows/Node CLI and the browser importer.
export function validateManifest(raw: unknown) {
  requireAsset(isRecord(raw) && raw.version === 1 && isRecord(raw.entities) &&
    (raw.images === undefined || isRecord(raw.images)) && (raw.audio === undefined || isRecord(raw.audio)),
  'Expected version 1 with an entities object and optional images/audio objects')
  const files = new Set<string>()
  function asset(path: unknown, types: RegExp, label: string): asserts path is string {
    requireAsset(isAssetPath(path) && types.test(path), `${label}: invalid relative asset path or extension`)
    files.add(path)
  }
  optionalText(raw.name, 60, 'name')
  for (const [group, types] of [['images', imageTypes], ['audio', audioTypes]] as const) {
    for (const [id, entry] of Object.entries(raw[group] ?? {})) {
      requireAsset(identifier.test(id), `${group}.${id}: invalid identifier`)
      asset(entry, types, `${group}.${id}`)
    }
  }
  if (raw.game !== undefined) {
    requireAsset(isRecord(raw.game), 'game: expected an object')
    optionalText(raw.game.name, 60, 'game.name')
    if (raw.game.logo !== undefined) asset(raw.game.logo, imageTypes, 'game.logo')
  }
  for (const [id, entity] of Object.entries(raw.entities)) {
    const label = `entities.${id}`
    requireAsset(identifier.test(id) && isRecord(entity), `${label}: invalid entity or identifier`)
    optionalText(entity.name, 60, label + '.name')
    optionalText(entity.description, 350, label + '.description')
    if (entity.sheet === undefined) {
      requireAsset(entity.animations === undefined && entity.offset === undefined && entity.scale === undefined &&
        entity.hitbox === undefined && entity.layer === undefined, `${label}: visual metadata requires a PNG sheet`)
      continue
    }
    asset(entity.sheet, /\.png$/i, label + '.sheet')
    requireAsset(isRecord(entity.animations) && Object.hasOwn(entity.animations, 'idle'), `${label}: a sheet needs an idle animation`)
    const offset = entity.offset ?? [0, 0]
    const scale = entity.scale ?? 1
    requireAsset(Array.isArray(offset) && offset.length === 2 && offset.every(value => finite(value) && Math.abs(value) <= 4096), `${label}.offset: invalid position`)
    requireAsset(finite(scale) && scale > 0 && scale <= 8, `${label}.scale: expected a number between 0 and 8`)
    requireAsset(Number.isSafeInteger(entity.layer ?? 0), `${label}.layer: expected an integer`)
    rectangle(entity.hitbox, label + '.hitbox', false)
    for (const [state, animation] of Object.entries(entity.animations)) {
      const key = `${label}.animations.${state}`
      requireAsset(states.has(state) && isRecord(animation) && Array.isArray(animation.frames) &&
        animation.frames.length > 0 && animation.frames.length <= 256 &&
        (animation.loop === undefined || typeof animation.loop === 'boolean') &&
        (state !== 'death' || !animation.loop), `${key}: invalid animation`)
      if (animation.sound !== undefined) requireAsset(typeof animation.sound === 'string' &&
        Object.hasOwn(raw.audio ?? {}, animation.sound), `${key}.sound: unknown audio identifier`)
      for (const [index, frame] of animation.frames.entries()) {
        const frameKey = `${key}.frames[${index}]`
        rectangle(frame, frameKey, true)
        const ms = (frame as AssetFrame).ms
        requireAsset(Number.isSafeInteger(ms) && ms > 0 && ms <= 60000, `${frameKey}.ms: expected an integer from 1 to 60000`)
      }
    }
  }
  return { manifest: raw as AssetManifest, files }
}

export function pngSize(bytes: Uint8Array, label: string) {
  requireAsset(bytes.length >= 24 && pngSignature.every((byte, i) => byte === bytes[i]), `${label}: invalid PNG header`)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  requireAsset(view.getUint32(8) === 13 && view.getUint32(12) === 0x49484452, `${label}: invalid PNG header`)
  const width = view.getUint32(16), height = view.getUint32(20)
  requireAsset(width > 0 && height > 0, `${label}: invalid sheet size`)
  return { width, height }
}

export function validateFrameBounds(manifest: AssetManifest, png: Map<string, { width: number; height: number }>) {
  for (const [id, entity] of Object.entries(manifest.entities)) {
    if (!entity.sheet) continue
    const size = png.get(entity.sheet)
    requireAsset(size, `entities.${id}.sheet: missing file ${entity.sheet}`)
    for (const [state, animation] of Object.entries(entity.animations ?? {})) {
      for (const [index, frame] of animation.frames.entries()) {
        requireAsset(frame.x + frame.width <= size.width && frame.y + frame.height <= size.height,
          `entities.${id}.animations.${state}.frames[${index}]: frame is outside the ${size.width}×${size.height} sheet`)
      }
    }
  }
}
