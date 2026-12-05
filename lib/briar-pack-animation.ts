import type { AnimationState, AssetEntity } from './asset-pack'
import { duration, frameAt, type LoadedPack } from './briar-pack'

type Sprite = { x: number; y: number; id: string; hit: number; attack: number; hitting: boolean; attacking: boolean }
type Actor = Sprite & { state: AnimationState; from: number; frame: number }

export class PackAnimation {
  private pack: LoadedPack | null = null
  private actors = new Map<number, Actor>()
  private serial = 0
  private now = 0
  private queue: { order: number; draw: () => void }[] = []
  private sounds: string[] = []

  begin(pack: LoadedPack | null, now: number) {
    if (pack !== this.pack) {
      this.actors.clear()
      this.pack = pack
    }
    this.serial++
    this.now = now
    this.sounds.length = 0
    this.queue.length = 0
  }

  image(key: string) {
    const path = this.pack?.manifest.images?.[key]
    return path ? this.pack?.images.get(path) : undefined
  }

  order(layer: number, draw: () => void) {
    if (this.pack) this.queue.push({ order: layer, draw })
    else draw()
  }

  preview(context: CanvasRenderingContext2D, id: string, x: number, y: number) {
    const entity = this.pack?.manifest.entities[id]
    return entity ? this.draw(context, entity, 'idle', x, y, 0) : false
  }

  render(context: CanvasRenderingContext2D, uid: number, sprite: Sprite, fallback: () => void) {
    const entity = this.pack?.manifest.entities[sprite.id]
    if (!entity?.sheet) { this.order(0, fallback); return }
    const before = this.actors.get(uid)
    let state: AnimationState = before && before.state !== 'death' ? before.state : 'idle'
    let from = before && before.state !== 'death' ? before.from : this.now
    const trigger = before && sprite.hit > before.hit && entity.animations?.hit ? 'hit' :
      before && sprite.attack > before.attack && entity.animations?.attack ? 'attack' : null
    const active = entity.animations?.[state]
    if (trigger) {
      state = trigger
      from = this.now
      this.sound(entity, trigger)
    } else if (state !== 'idle' && active && this.now - from >= duration(active) &&
      !(active.loop && (state === 'hit' ? sprite.hitting : sprite.attacking))) {
      state = 'idle'
      from = this.now
    } else if (!before) this.sound(entity, 'idle')
    this.actors.set(uid, { ...sprite, state, from, frame: this.serial })
    this.order(entity.layer ?? 0, () => {
      if (!this.draw(context, entity, state, sprite.x, sprite.y, this.now - from)) fallback()
    })
  }

  finish(context: CanvasRenderingContext2D) {
    for (const [uid, actor] of this.actors) {
      if (actor.frame === this.serial) continue
      const entity = this.pack?.manifest.entities[actor.id]
      const death = entity?.animations?.death
      if (!entity || !death) { this.actors.delete(uid); continue }
      if (actor.state !== 'death') {
        actor.state = 'death'
        actor.from = this.now
        this.sound(entity, 'death')
      }
      if (this.now - actor.from >= duration(death)) { this.actors.delete(uid); continue }
      this.order(entity.layer ?? 0, () => { this.draw(context, entity, 'death', actor.x, actor.y, this.now - actor.from) })
    }
    this.queue.sort((a, b) => a.order - b.order).forEach(item => item.draw())
    return this.sounds
  }

  private sound(entity: AssetEntity, state: AnimationState) {
    const sound = entity.animations?.[state]?.sound
    if (sound) this.sounds.push(sound)
  }

  private draw(context: CanvasRenderingContext2D, entity: AssetEntity, state: AnimationState, x: number, y: number, elapsed: number) {
    const sheet = entity.sheet && this.pack?.images.get(entity.sheet)
    const animation = entity.animations?.[state] ?? entity.animations?.idle
    if (!sheet || !animation) return false
    const frame = frameAt(animation, elapsed, animation.loop ?? state === 'idle')
    const scale = (entity.scale ?? 1) / 64
    const offset = entity.offset ?? [-frame.width / 2, -frame.height]
    context.drawImage(sheet, frame.x, frame.y, frame.width, frame.height,
      x + offset[0] * scale, y + offset[1] * scale, frame.width * scale, frame.height * scale)
    return true
  }
}
