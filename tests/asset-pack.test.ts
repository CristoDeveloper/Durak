import { describe, expect, it } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import { pngSize, validateFrameBounds, validateManifest } from '../lib/asset-pack'
import { frameAt, unpackZip } from '../lib/briar-pack'

const png = Uint8Array.from(Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0koAAAAASUVORK5CYII=', 'base64'))
const frame = { x: 0, y: 0, width: 1, height: 1, ms: 100 }

describe('shared asset manifest', () => {
  it('accepts a legacy sheet and validates bounds from its real header', () => {
    const { manifest, files } = validateManifest({
      version: 1, entities: { needle: { sheet: 'plants/needle.png',
        hitbox: { x: -1, y: -1, width: 2, height: 2 },
        animations: { idle: { frames: [frame] } },
      } },
    })
    expect([...files]).toEqual(['plants/needle.png'])
    expect(() => validateFrameBounds(manifest, new Map([['plants/needle.png', pngSize(png, 'needle')]]))).not.toThrow()
    expect(() => validateFrameBounds(manifest, new Map())).toThrow(/missing file/)
    expect(() => validateFrameBounds(manifest, new Map([['plants/needle.png', { width: 0, height: 1 }]]))).toThrow(/outside/)
  })

  it('selects timed frames in both one-shot and looping animations', () => {
    const animation = { frames: [frame, { ...frame, x: 1, ms: 50 }] }
    expect(frameAt(animation, 99, true).x).toBe(0)
    expect(frameAt(animation, 100, true).x).toBe(1)
    expect(frameAt(animation, 150, true).x).toBe(0)
    expect(frameAt(animation, 150, false).x).toBe(1)
  })

  it('imports a single wrapper folder and persists only declared media', async () => {
    const archive = zipSync({
      'mist/manifest.json': strToU8(JSON.stringify({ version: 1, name: 'Mist', game: { logo: 'ui/logo.png' }, entities: {} })),
      'mist/ui/logo.png': png,
      'mist/ui/unused.png': png,
    })
    const pack = await unpackZip(new Blob([Uint8Array.from(archive).buffer]), 'Archive')
    expect(pack.label).toBe('Mist')
    expect(Object.keys(pack.files)).toEqual(['ui/logo.png'])
    expect(pack.files['ui/logo.png'].type).toBe('image/png')
  })

  it('rejects unsafe ZIP paths and missing references', async () => {
    const manifest = strToU8(JSON.stringify({ version: 1, entities: {}, images: { cover: 'missing.png' } }))
    const zip = (entries: Record<string, Uint8Array>) => new Blob([Uint8Array.from(zipSync(entries)).buffer])
    await expect(unpackZip(zip({ 'manifest.json': manifest }), 'Missing')).rejects.toThrow(/missing.png/)
    await expect(unpackZip(zip({ 'manifest.json': manifest, '../outside.png': png }), 'Outside')).rejects.toThrow(/invalid entry path/)
  })
})
