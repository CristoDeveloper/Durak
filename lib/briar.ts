import { plants, plantIds, raiders, raiderIds, type PlantSpec, type PlantId, type RaiderSpec, type RaiderId } from './briar-roster.ts'

export const tickMs = 100
export const cols = 9
export const pvpTicks = 1500
export type Mode = 'campaign' | 'duel' | 'coop' | 'tutorial'
export type Stats = { kills: number; damage: number; collected: number; planted: number; survived: number; wave: number }
export type Player = { amber: number; red: number; deck: PlantId[]; cooldown: Record<string, number>; alive: boolean; stats: Stats }
export type Plant = { uid: number; type: PlantId; row: number; col: number; hp: number; shell: number; shellAt: number; next: number; flash: number; worked: number }
export type Raider = { uid: number; type: RaiderId; row: number; x: number; hp: number; armor: number; slow: number; stun: number; next: number; ability: number; flash: number }
type Shot = { uid: number; row: number; x: number; from: number; damage: number; speed: number; born: number; to?: number; until?: number; kind: PlantSpec['kind']; fire: boolean }
export type Light = { uid: number; owner: number; row: number; x: number; born: number; expires: number; value: number; red: boolean; falling: boolean }
type Effect = { uid: number; kind: 'fire' | 'ice' | 'hit' | 'armor' | 'break' | 'light' | 'deploy' | 'surge'; row: number; x: number; tick: number }
type Spawn = { row: number; type: RaiderId; tick: number }
type Sweep = { row: number; x: number; active: boolean }
export type Field = {
  schema: 1; mode: Mode; seed: number; level: number; tick: number; rows: number; width: number; defender: number
  players: Player[]; plants: Plant[]; raiders: Raider[]; shots: Shot[]; lights: Light[]; sweeps: Sweep[]
  effects: Effect[]; spawns: Spawn[]; scorched: Record<string, number>; wave: number; totalWaves: number
  nextWave: number; nextLight: number; nextRed: number; uid: number; result: 'clear' | 'breach' | 'eliminated' | null
  discoveredPlants: PlantId[]; encountered: RaiderId[]; tutorial: number
}
export type Intent =
  | { kind: 'plant'; row: number; col: number; type: PlantId }
  | { kind: 'remove'; row: number; col: number }
  | { kind: 'spawn'; row: number; type: RaiderId }
  | { kind: 'collect'; uid: number }

export const terrainFor = (level: number) => level % 4 === 0 ? 'fog' : level % 4 === 2 ? 'rain' : 'clear'
export const raiderDeck: RaiderId[] = ['rust','horn','boiler','leap','fuse','shield','track','volatile','hover','auger','coil','titan','rivet']

function random(g: Field) {
  g.seed = (Math.imul(g.seed, 1664525) + 1013904223) >>> 0
  return g.seed / 4294967296
}

function draw<T>(g: Field, choices: readonly T[]) {
  return choices[Math.floor(random(g) * choices.length)]
}

export function owner(g: Field, row: number) { return g.mode === 'coop' ? Math.floor(row / 3) : g.defender }
const uid = (g: Field) => ++g.uid
const samePlot = (g: Field, a: number, b: number) => owner(g, a) === owner(g, b)

function chart(g: Field): PlantId[] {
  const attack: PlantId[] = ['needle','moss','sling','ice','twin','fan']
  const support: PlantId[] = ['stone','gate','trap','barbs','jaw','hammer','lamp']
  const first = draw(g, attack)
  const second = draw(g, support)
  const pool = plantIds.filter(key => key !== first && key !== second)
  const cards = [first, second]
  while (cards.length < 8) cards.push(pool.splice(Math.floor(random(g) * pool.length), 1)[0])
  return cards
}

export function createField(mode: Mode, seed: number, level = 1, seats = 1, defender = 0): Field {
  const count = mode === 'duel' ? 2 : mode === 'coop' ? Math.min(3, Math.max(2, seats)) : 1
  const rows = mode === 'coop' ? 3 * count : 5
  const g: Field = {
    schema: 1, mode, seed: seed >>> 0, level, rows, width: cols, defender: mode === 'duel' && defender === 1 ? 1 : 0,
    tick: 0, players: [], plants: [], raiders: [], shots: [], lights: [], sweeps: [], effects: [], spawns: [],
    scorched: {}, wave: 0, totalWaves: Math.min(6, 2 + Math.floor((level - 1) / 3)), nextWave: 95,
    nextLight: 12, nextRed: 115, uid: 0, result: null, discoveredPlants: [], encountered: [], tutorial: 0,
  }
  g.players = Array.from({ length: count }, () => ({
    amber: mode === 'tutorial' ? 70 : mode === 'duel' ? 380 : mode === 'coop' ? 220 : 285, red: mode === 'duel' ? 85 : 0,
    deck: mode === 'tutorial' ? ['needle','lamp','stone'] : chart(g), alive: true, cooldown: {},
    stats: { kills: 0, damage: 0, collected: 0, planted: 0, survived: 0, wave: 0 },
  }))
  g.discoveredPlants = [...new Set(g.players.flatMap(player => player.deck))]
  g.sweeps = Array.from({ length: rows }, (_, row) => ({ row, x: -.59, active: false }))
  if (mode === 'tutorial') {
    light(g, 0, 2, 4.5, 65, false, false)
    g.nextLight = 80
  }
  return g
}

function effect(g: Field, kind: Effect['kind'], row: number, x: number) {
  g.effects.push({ uid: uid(g), kind, row, x, tick: g.tick })
}

function light(g: Field, player: number, row: number, x: number, value: number, red: boolean, falling: boolean) {
  const index = red ? 4 : falling ? player : 8 + row * cols + Math.floor(x)
  g.lights.push({ uid: g.tick * 128 + index + 1, owner: player, row, x, born: g.tick, expires: g.tick + 145, value, red, falling })
}

function spawn(g: Field, row: number, type: RaiderId, x = cols + .44) {
  const spec = raiders[type]
  g.raiders.push({ uid: uid(g), type, row, x, hp: spec.hp, armor: spec.armor, slow: 0, stun: 0,
    next: g.tick, ability: g.tick + (spec.kind === 'spark' ? 66 : 120), flash: -5 })
  if (!g.encountered.includes(type)) g.encountered.push(type)
}

export function command(g: Field, seat: number, input: Intent): string | null {
  const player = g.players[seat]
  if (!player?.alive || g.result) return 'This match is over for you.'
  const attacking = g.mode === 'duel' && seat !== g.defender
  if (input.kind === 'collect') {
    const index = g.lights.findIndex(item => item.uid === input.uid && item.owner === seat)
    const item = g.lights[index]
    if (!item || item.expires <= g.tick) return 'That light has faded.'
    g.lights.splice(index, 1)
    if (item.red) player.red += item.value
    else player.amber += item.value
    player.stats.collected += item.value
    effect(g, 'light', item.row, item.x)
    if (g.mode === 'tutorial' && g.tutorial === 0) g.tutorial++
    return null
  }
  if (!Number.isInteger(input.row) || input.row < 0 || input.row >= g.rows) return 'Choose a lane on the field.'
  if (input.kind === 'spawn') {
    if (!attacking || !raiderDeck.includes(input.type)) return 'Only the raider commander can deploy this unit.'
    const spec = raiders[input.type]
    if (g.tick < 110) return 'Deployment opens after preparation.'
    if ((player.cooldown[input.type] ?? 0) > g.tick) return 'This unit is recharging.'
    if (player.red < spec.cost) return 'Collect more Red Sun.'
    player.red -= spec.cost
    player.cooldown[input.type] = g.tick + spec.cooldown
    spawn(g, input.row, input.type)
    effect(g, 'deploy', input.row, cols + .44)
    return null
  }
  if (attacking || owner(g, input.row) !== seat) return 'This plot belongs to another player.'
  if (!Number.isInteger(input.col) || input.col < 0 || input.col >= cols) return 'Choose a cell in your plot.'
  const existing = g.plants.find(plant => plant.row === input.row && plant.col === input.col && plant.hp > 0)
  if (input.kind === 'remove') {
    if (!existing) return 'There is nothing to dig up here.'
    if (g.mode === 'tutorial' && g.tutorial < 4) return 'Finish the previous tutorial step first.'
    if (existing.shell) existing.shell = 0
    else existing.hp = 0
    if (g.mode === 'tutorial' && g.tutorial === 4) g.tutorial++
    effect(g, 'break', input.row, input.col + .5)
    return null
  }
  if (!player.deck.includes(input.type)) return 'This seed is outside your deck.'
  if (g.mode === 'tutorial' && ((g.tutorial === 1 && (input.type !== 'needle' || input.row !== 2)) ||
    (g.tutorial === 2 && input.type !== 'lamp') || g.tutorial === 0)) return 'Follow the highlighted tutorial step.'
  const spec = plants[input.type]
  if ((g.scorched[input.row * cols + input.col] ?? 0) > g.tick) return 'The soil is still scorched.'
  if (spec.kind === 'shell' ? !existing || existing.shell > 0 : !!existing) return spec.kind === 'shell' ? 'Choose an unprotected plant.' : 'This cell is occupied.'
  if ((player.cooldown[input.type] ?? 0) > g.tick) return 'This seed is recharging.'
  if (player.amber < spec.cost) return 'Collect more amber.'
  player.amber -= spec.cost
  player.stats.planted++
  player.cooldown[input.type] = g.tick + spec.cooldown
  if (existing) { existing.shell = spec.hp; existing.shellAt = g.tick }
  else g.plants.push({ uid: uid(g), type: input.type, row: input.row, col: input.col, hp: spec.hp,
    shell: 0, shellAt: 0, next: g.tick + (spec.period || 1), flash: -5, worked: -12 })
  if (g.mode === 'tutorial' && g.tutorial === 1) {
    g.tutorial++
    spawn(g, 2, 'rust', 8.3)
  } else if (g.mode === 'tutorial' && g.tutorial === 2) {
    g.tutorial++
  }
  effect(g, 'deploy', input.row, input.col + .5)
  return null
}

function harm(g: Field, r: Raider, damage: number, ignoreArmor = false) {
  if (r.hp <= 0) return
  const stats = g.players[owner(g, r.row)].stats
  if (r.armor > 0 && !ignoreArmor) {
    const used = Math.min(damage, r.armor)
    r.armor -= used
    damage -= used
    stats.damage += used
    if (r.armor === 0) effect(g, 'armor', r.row, r.x)
  }
  stats.damage += Math.min(damage, r.hp)
  r.hp -= damage
  r.flash = g.tick
  if (r.hp <= 0) {
    stats.kills++
    effect(g, 'break', r.row, r.x)
  }
}

function hurtPlant(g: Field, p: Plant, damage: number) {
  const blocked = Math.min(p.shell, damage)
  p.shell -= blocked
  p.hp -= damage - blocked
  p.flash = g.tick
  if (blocked && p.shell === 0) effect(g, 'armor', p.row, p.col + .5)
  if (p.hp <= 0) effect(g, 'break', p.row, p.col + .5)
}

function fire(g: Field, p: Plant, row: number, target: Raider, def: PlantSpec, delay = 0) {
  const ballistic = def.kind === 'arc' || def.kind === 'splash' || def.kind === 'stun'
  g.shots.push({ uid: uid(g), row, x: p.col + .64, from: p.col + .64, damage: def.damage, speed: .35,
    born: g.tick + delay, kind: def.kind, fire: false,
    ...(ballistic ? { to: target.x - .36, until: g.tick + 8 + Math.ceil(Math.abs(target.x - p.col) / 2) } : {}) })
}

function grow(g: Field, p: Plant, lanes: Raider[][]) {
  if (p.hp <= 0 || p.next > g.tick) return
  const def: PlantSpec = plants[p.type]
  if (!def.period) return
  const { row, col } = p
  const x = col + .5
  const found = (lane: number, behind = false) => (lanes[lane] ?? []).find(r => r.hp > 0 &&
    Math.abs(r.x - x) <= def.reach && (behind || r.x >= x - .26))
  const nearest = found(row, ['mine','spikes','blast','leap','line'].includes(def.kind))
  if (def.kind === 'light') {
    light(g, owner(g, row), row, x, def.damage, false, false)
    if (g.mode === 'tutorial' && g.tutorial === 3) g.tutorial++
  } else if (def.kind === 'freeze' || def.kind === 'blast' || def.kind === 'line' || ((def.kind === 'mine' || def.kind === 'leap') && nearest)) {
    for (const r of g.raiders) {
      if (!samePlot(g, row, r.row)) continue
      if (def.kind === 'freeze') r.stun = Math.max(r.stun, g.tick + 45)
      else if (def.kind === 'line' ? r.row !== row :
        Math.hypot(r.row - row, r.x - x) > def.reach || ((def.kind === 'mine' || def.kind === 'leap') && airborne(r))) continue
      harm(g, r, def.damage, def.kind === 'freeze')
    }
    if (p.type === 'nova') g.scorched[row * cols + col] = g.tick + 160
    if (def.kind === 'line') for (let cell = 0; cell < cols; cell++) effect(g, 'fire', row, cell + .5)
    else effect(g, def.kind === 'freeze' ? 'ice' : 'fire', row, x)
    p.hp = 0
  } else if (def.kind === 'fan') {
    let fired = false
    for (let lane = Math.max(0, row - 1); lane <= Math.min(g.rows - 1, row + 1); lane++) {
      const target = samePlot(g, row, lane) ? found(lane) : undefined
      if (target) { fire(g, p, lane, target, def); fired = true }
    }
    if (!fired) return
  } else if (!nearest || (def.kind === 'spikes' && airborne(nearest))) return
  else if (def.kind === 'bite' || def.kind === 'spikes') harm(g, nearest, def.damage)
  else if (def.kind === 'pierce') {
    for (const r of lanes[row]) if (r.x >= x - .26 && r.x - x <= def.reach) harm(g, r, def.damage)
    effect(g, 'ice', row, x + .8)
  } else {
    const count = p.type === 'salvo' ? 3 : def.kind === 'burst' ? 2 : 1
    for (let i = 0; i < count; i++) fire(g, p, row, nearest, def, i * 2)
  }
  p.worked = g.tick
  p.next = g.tick + def.period
}

function airborne(r: Raider) {
  return (raiders[r.type].kind === 'hover' && r.x > 1.8) || (raiders[r.type].kind === 'tunnel' && r.x > 3.8)
}

function projectiles(g: Field, lanes: Raider[][], planted: Plant[][]) {
  g.shots = g.shots.filter(shot => {
    if (shot.born > g.tick) return true
    const lane = lanes[shot.row]
    if (shot.to !== undefined && shot.until !== undefined) {
      shot.x = shot.from + (shot.to - shot.from) * Math.max(0, Math.min(1, (g.tick - shot.born) / (shot.until - shot.born)))
      if (g.tick < shot.until) return true
      const targets = shot.kind === 'splash' ? g.raiders : lane
      for (const r of targets) if (r.hp > 0 && samePlot(g, shot.row, r.row) &&
        Math.hypot(r.row - shot.row, r.x - shot.x) <= (shot.kind === 'splash' ? 1.4 : .82)) {
        harm(g, r, shot.damage, raiders[r.type].kind === 'shield')
        if (shot.kind === 'stun' && random(g) < .3) r.stun = g.tick + 22
        if (shot.kind !== 'splash') break
      }
      effect(g, shot.kind === 'splash' ? 'fire' : 'hit', shot.row, shot.x)
      return false
    }
    const end = shot.x + shot.speed
    const amp = planted[shot.row].find(p => p.type === 'kiln' && p.hp > 0 && p.col + .5 >= shot.x && p.col + .5 <= end)
    if (amp && !shot.fire) { shot.damage = Math.floor(shot.damage * 1.65); shot.fire = true }
    const target = lane.find(r => r.hp > 0 && r.x >= shot.x - .20 && r.x <= end + .16 &&
      !(raiders[r.type].kind === 'tunnel' && airborne(r)))
    if (target) {
      harm(g, target, shot.damage)
      if (shot.kind === 'frost' && !shot.fire) target.slow = g.tick + 44
      effect(g, shot.fire ? 'fire' : 'hit', shot.row, target.x)
      return false
    }
    shot.x = end
    return shot.x < cols + 1.15
  })
}

function movement(g: Field, r: Raider, lane: Plant[], raiderLane: Raider[]) {
  const def: RaiderSpec = raiders[r.type]
  if (r.hp <= 0 || !g.players[owner(g, r.row)].alive || r.stun > g.tick) return
  if (def.kind === 'caller' && g.tick >= r.ability) {
    for (const row of [r.row - 1, r.row + 1]) if (row >= 0 && row < g.rows && samePlot(g, row, r.row)) spawn(g, row, 'drone', Math.min(9.4, r.x + .65))
    r.ability = g.tick + 150
  }
  if (def.kind === 'spark' && g.tick >= r.ability) {
    for (const p of g.plants) if (p.hp > 0 && samePlot(g, p.row, r.row) && Math.hypot(p.row - r.row, p.col + .5 - r.x) < 1.3) hurtPlant(g, p, 270)
    r.hp = 0
    effect(g, 'fire', r.row, r.x)
    return
  }
  if (def.kind === 'boss' && r.hp < def.hp * .55 && r.ability !== 0) {
    spawn(g, r.row, 'rivet', Math.max(-.1, r.x - 1.15))
    r.ability = 0
  }
  const blocker = airborne(r) ? undefined : lane.find(p => p.hp > 0 && p.type !== 'barbs' &&
    r.x >= p.col + .32 && r.x <= p.col + .89)
  if (blocker && (def.kind === 'vault' || def.kind === 'spring') && blocker.type !== 'gate' &&
    (def.kind === 'vault' ? r.ability > 0 : r.ability <= g.tick)) {
    r.x = blocker.col + .17
    r.ability = def.kind === 'vault' ? 0 : g.tick + 45
    effect(g, 'deploy', r.row, r.x)
  } else if (blocker) {
    if (r.next <= g.tick) { hurtPlant(g, blocker, def.damage); r.next = g.tick + 6 }
  } else {
    const boosted = raiderLane.some(other => other.type === 'horn' && other.uid !== r.uid && other.hp > 0 && Math.abs(other.x - r.x) < 1.5)
    const speed = def.speed * (r.slow > g.tick ? .52 : 1) * (def.kind === 'rage' && !r.armor ? 1.8 : 1) * (boosted ? 1.28 : 1)
    r.x -= speed
  }
}

function planWave(g: Field) {
  const scale = g.mode === 'coop' ? g.wave + 1 : g.level + Math.floor(g.wave / 2)
  const surge = g.wave % 3 === 0 || (g.mode === 'campaign' && g.wave === g.totalWaves)
  const pressure = Math.min(35, 3 + Math.floor(2.4 * Math.log2(scale + 1)) + (surge ? 4 : 0))
  const roster = raiderIds.filter(id => raiders[id].tier <= scale)
  const spacing = Math.max(7, 24 - Math.floor(4 * Math.log2(scale + 1)))
  for (let seat = 0; seat < g.players.length; seat++) {
    if (!g.players[seat].alive) continue
    const start = g.mode === 'coop' ? seat * 3 : 0
    const count = g.mode === 'coop' ? 3 : g.rows
    for (let i = 0; i < pressure + (g.mode === 'coop' ? 1 : 0); i++) {
      const row = start + (i + Math.floor(random(g) * count)) % count
      const type = i === 0 || random(g) < .24 ? 'rust' : draw(g, roster)
      g.spawns.push({ row, type, tick: g.tick + i * spacing + Math.floor(random(g) * 11) + seat * 3 })
    }
  }
  if (surge) effect(g, 'surge', Math.floor(g.rows / 2), 5)
}

export function step(g: Field) {
  if (g.result) return
  g.tick++
  for (const player of g.players) if (player.alive) {
    player.stats.survived = g.tick
    player.stats.wave = g.wave
  }
  if (g.tick >= g.nextLight) {
    for (let seat = 0; seat < g.players.length; seat++) {
      if (!g.players[seat].alive || (g.mode === 'duel' && seat !== g.defender)) continue
      const row = g.mode === 'coop' ? seat * 3 + Math.floor(random(g) * 3) : Math.floor(random(g) * g.rows)
      const generator = g.players[seat].deck.some(id => plants[id].kind === 'light')
      light(g, seat, row, .6 + random(g) * 7.85, generator ? 32 : 46, false, true)
    }
    g.nextLight += terrainFor(g.level) === 'rain' ? 23 : 27
  }
  if (g.mode === 'duel' && g.tick >= g.nextRed) {
    light(g, 1 - g.defender, Math.floor(random(g) * g.rows), 8.9 + random(g) * .55, g.tick < 420 ? 45 : 55, true, true)
    g.nextRed += 29
  }
  if ((g.mode === 'campaign' || g.mode === 'coop') && g.tick >= g.nextWave && !g.spawns.length && !g.raiders.length) {
    if (g.mode === 'campaign' && g.wave === g.totalWaves) { g.result = 'clear'; return }
    g.wave++
    planWave(g)
    g.nextWave = g.tick + 205
  }
  for (const item of g.spawns) if (item.tick <= g.tick && g.players[owner(g, item.row)].alive) spawn(g, item.row, item.type)
  g.spawns = g.spawns.filter(item => item.tick > g.tick)
  const lanePlants: Plant[][] = Array.from({ length: g.rows }, () => [])
  const laneRaiders: Raider[][] = Array.from({ length: g.rows }, () => [])
  for (const p of g.plants) lanePlants[p.row].push(p)
  for (const r of g.raiders) laneRaiders[r.row].push(r)
  for (const lane of laneRaiders) lane.sort((a,b) => a.x - b.x)
  for (const p of g.plants) if (g.players[owner(g, p.row)].alive) grow(g, p, laneRaiders)
  projectiles(g, laneRaiders, lanePlants)
  for (const r of [...g.raiders]) {
    movement(g, r, lanePlants[r.row], laneRaiders[r.row])
    if (r.hp <= 0 || r.x > -.36 || !g.players[owner(g, r.row)].alive) continue
    const sweep = g.sweeps.find(item => item.row === r.row)
    if (sweep) sweep.active = true
    else if (g.mode === 'coop') g.players[owner(g, r.row)].alive = false
    else { g.result = 'breach'; break }
  }
  for (const sweep of g.sweeps) if (sweep.active) {
    sweep.x += .64
    for (const r of laneRaiders[sweep.row]) if (r.x <= sweep.x + .52) harm(g, r, 9999)
  }
  g.sweeps = g.sweeps.filter(item => item.x < cols + 1)
  g.raiders = g.raiders.filter(r => r.hp > 0 && g.players[owner(g, r.row)].alive)
  g.plants = g.plants.filter(p => p.hp > 0)
  g.lights = g.lights.filter(item => item.expires > g.tick && g.players[item.owner].alive)
  g.effects = g.effects.filter(item => item.tick > g.tick - 10)
  if (g.mode === 'coop' && g.players.every(player => !player.alive)) g.result = 'eliminated'
  if (g.mode === 'duel' && g.tick >= pvpTicks && !g.result) g.result = 'clear'
  if (g.mode === 'tutorial' && g.tutorial === 5 && !g.raiders.length) g.result = 'clear'
}

export function advance(g: Field, target: number) {
  while (g.tick < target && !g.result) step(g)
  return g
}

export function lightY(light: Light, tick: number) {
  const drop = Math.max(0, Math.min(1, (tick - light.born) / 13))
  return light.row + .42 - (light.falling ? (1 - drop) * 1.1 : 0)
}
