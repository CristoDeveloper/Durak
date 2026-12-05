type PlantKind = 'bolt' | 'light' | 'wall' | 'blast' | 'mine' | 'frost' | 'bite' | 'burst' |
  'fan' | 'line' | 'spikes' | 'leap' | 'amp' | 'shell' | 'arc' | 'stun' | 'splash' | 'pierce' | 'freeze'

export type PlantSpec = {
  name: string; kind: PlantKind; cost: number; hp: number; damage: number; period: number
  cooldown: number; reach: number; color: string; note: string
}

export const plants = {
  needle: { name: 'Needle Reed', kind: 'bolt', cost: 65, hp: 100, damage: 23, period: 14, cooldown: 20, reach: 10, color: '#b3dd66', note: 'Steady long-range fire across one lane.' },
  lamp: { name: 'Amber Bell', kind: 'light', cost: 50, hp: 85, damage: 30, period: 75, cooldown: 40, reach: 0, color: '#ffcb65', note: 'Grows an amber light you can collect every few seconds.' },
  stone: { name: 'Slate Aloe', kind: 'wall', cost: 50, hp: 480, damage: 0, period: 0, cooldown: 80, reach: 0, color: '#76b4a3', note: 'Holds the line while your shooters reload.' },
  pop: { name: 'Fireglass', kind: 'blast', cost: 110, hp: 100, damage: 310, period: 5, cooldown: 125, reach: 1.65, color: '#ff8b67', note: 'Bursts across nearby cells, including adjacent lanes you own.' },
  trap: { name: 'Buried Ember', kind: 'mine', cost: 30, hp: 75, damage: 230, period: 38, cooldown: 65, reach: .52, color: '#d7915f', note: 'Arms underground, then ignites when a raider approaches.' },
  ice: { name: 'Rime Thistle', kind: 'frost', cost: 105, hp: 95, damage: 17, period: 17, cooldown: 35, reach: 10, color: '#99eaf4', note: 'Cold darts slow a raider for several seconds.' },
  jaw: { name: 'Snap Basil', kind: 'bite', cost: 90, hp: 170, damage: 210, period: 49, cooldown: 45, reach: .95, color: '#d69cf0', note: 'Clamps down at short range, then rests between bites.' },
  twin: { name: 'Twin Quill', kind: 'burst', cost: 120, hp: 105, damage: 19, period: 15, cooldown: 35, reach: 10, color: '#d0eb83', note: 'Fires two staggered darts down one lane.' },
  fan: { name: 'Compass Reed', kind: 'fan', cost: 155, hp: 100, damage: 19, period: 17, cooldown: 48, reach: 10, color: '#69e6af', note: 'Covers its own lane and nearby lanes within your plot.' },
  flare: { name: 'Cinder Iris', kind: 'line', cost: 135, hp: 80, damage: 450, period: 5, cooldown: 155, reach: 10, color: '#ff7a56', note: 'Fires a wall of heat along the entire lane.' },
  barbs: { name: 'Burr Mat', kind: 'spikes', cost: 55, hp: 120, damage: 14, period: 8, cooldown: 28, reach: .52, color: '#aaac7b', note: 'Armored raiders pass over it, taking damage as they walk.' },
  gate: { name: 'Iron Agave', kind: 'wall', cost: 100, hp: 900, damage: 0, period: 0, cooldown: 125, reach: 0, color: '#719e9c', note: 'A tall barricade that also stops raiders from vaulting.' },
  hammer: { name: 'Latch Orchid', kind: 'leap', cost: 60, hp: 120, damage: 400, period: 3, cooldown: 75, reach: 1.35, color: '#f1a1c9', note: 'Leaps onto an approaching threat and breaks on impact.' },
  lantern: { name: 'Prism Bloom', kind: 'light', cost: 100, hp: 115, damage: 65, period: 82, cooldown: 58, reach: 0, color: '#f8db97', note: 'Generates a larger amber light, with a higher upfront cost.' },
  salvo: { name: 'Whorl Cannon', kind: 'burst', cost: 180, hp: 115, damage: 17, period: 11, cooldown: 56, reach: 10, color: '#78cfc0', note: 'Launches a rapid volley of three darts.' },
  kiln: { name: 'Kiln Vine', kind: 'amp', cost: 85, hp: 140, damage: 0, period: 0, cooldown: 38, reach: 0, color: '#ff9c5c', note: 'Ignites friendly darts that pass through this cell.' },
  armor: { name: 'Bramble Collar', kind: 'shell', cost: 75, hp: 320, damage: 0, period: 0, cooldown: 52, reach: 0, color: '#bd8eff', note: 'Wraps an established plant with a separate layer of protection.' },
  sling: { name: 'Quartz Pod', kind: 'arc', cost: 85, hp: 100, damage: 32, period: 18, cooldown: 28, reach: 10, color: '#acc6f6', note: 'Lobs a seed over shields and hits the chassis directly.' },
  shock: { name: 'Static Pollen', kind: 'stun', cost: 105, hp: 98, damage: 25, period: 19, cooldown: 42, reach: 9, color: '#ece27f', note: 'Lobs charged pods. Some briefly lock a raider in place.' },
  mortar: { name: 'Cobalt Gourd', kind: 'splash', cost: 155, hp: 130, damage: 49, period: 24, cooldown: 50, reach: 10, color: '#879fed', note: 'Heavy pods damage nearby raiders at the impact point.' },
  moss: { name: 'Spark Moss', kind: 'bolt', cost: 35, hp: 72, damage: 15, period: 12, cooldown: 18, reach: 3.2, color: '#b8e3ae', note: 'Inexpensive and quick, with a short firing range.' },
  mist: { name: 'Haze Cap', kind: 'pierce', cost: 90, hp: 108, damage: 21, period: 16, cooldown: 34, reach: 3.6, color: '#b3a5ec', note: 'A cloud of spores pierces every raider within reach.' },
  nova: { name: 'Dusk Anemone', kind: 'blast', cost: 185, hp: 110, damage: 520, period: 8, cooldown: 230, reach: 3.15, color: '#f06491', note: 'Broad blast. The affected cell stays scorched for a while.' },
  hush: { name: 'Hush Lotus', kind: 'freeze', cost: 120, hp: 95, damage: 18, period: 6, cooldown: 160, reach: 10, color: '#abedfa', note: 'Briefly freezes every raider in your plot.' },
} satisfies Record<string, PlantSpec>
export type PlantId = keyof typeof plants
export const plantIds = Object.keys(plants) as PlantId[]

type RaiderKind = 'walker' | 'rally' | 'armor' | 'vault' | 'rage' | 'shield' | 'runner' | 'caller' |
  'echo' | 'spark' | 'hover' | 'tunnel' | 'spring' | 'boss'
export type RaiderSpec = {
  name: string; kind: RaiderKind; hp: number; armor: number; speed: number; damage: number
  cost: number; cooldown: number; tier: number; color: string; note: string
}

export const raiders = {
  rust: { name: 'Rust Scout', kind: 'walker', hp: 100, armor: 0, speed: .042, damage: 11, cost: 45, cooldown: 12, tier: 0, color: '#e78853', note: 'A cheap, steady raider with no armor.' },
  horn: { name: 'Signal Horn', kind: 'rally', hp: 115, armor: 0, speed: .047, damage: 9, cost: 75, cooldown: 42, tier: 2, color: '#f4a85b', note: 'Nearby machines advance faster while its beacon is active.' },
  boiler: { name: 'Tin Boiler', kind: 'armor', hp: 100, armor: 90, speed: .033, damage: 14, cost: 85, cooldown: 25, tier: 1, color: '#d9bc9c', note: 'Its outer plating absorbs damage first.' },
  plate: { name: 'Copper Bastion', kind: 'armor', hp: 130, armor: 200, speed: .025, damage: 15, cost: 130, cooldown: 50, tier: 4, color: '#c88d5d', note: 'Heavy detachable plating, vulnerable to long sieges.' },
  leap: { name: 'Cable Jumper', kind: 'vault', hp: 120, armor: 0, speed: .048, damage: 12, cost: 95, cooldown: 36, tier: 3, color: '#fcbe75', note: 'Vaults over its first low obstruction.' },
  fuse: { name: 'Fused Relay', kind: 'rage', hp: 125, armor: 60, speed: .031, damage: 14, cost: 105, cooldown: 34, tier: 3, color: '#ff906b', note: 'Speeds up sharply when its regulator is broken.' },
  shield: { name: 'Mirror Cart', kind: 'shield', hp: 115, armor: 195, speed: .029, damage: 12, cost: 125, cooldown: 42, tier: 5, color: '#b9c9cb', note: 'Blocks straight darts. Lobbed pods clear the shield.' },
  track: { name: 'Dash Tread', kind: 'runner', hp: 105, armor: 65, speed: .062, damage: 13, cost: 120, cooldown: 38, tier: 4, color: '#eac078', note: 'Accelerates on open ground and carries light armor.' },
  choir: { name: 'Relay Choir', kind: 'caller', hp: 155, armor: 45, speed: .030, damage: 12, cost: 165, cooldown: 86, tier: 6, color: '#c0a3ed', note: 'Deploys escort drones in free lanes inside the plot.' },
  drone: { name: 'Relay Drone', kind: 'echo', hp: 62, armor: 0, speed: .058, damage: 7, cost: 35, cooldown: 16, tier: 4, color: '#d9a8f3', note: 'Small and fast. Useful as an escort or a distraction.' },
  volatile: { name: 'Arc Crate', kind: 'spark', hp: 100, armor: 0, speed: .041, damage: 10, cost: 100, cooldown: 45, tier: 5, color: '#ff985f', note: 'Discharges an area pulse if it survives long enough.' },
  hover: { name: 'Mist Glider', kind: 'hover', hp: 115, armor: 0, speed: .044, damage: 10, cost: 110, cooldown: 48, tier: 6, color: '#96dce5', note: 'Floats over ground traps and lands near the greenhouse.' },
  auger: { name: 'Auger Rig', kind: 'tunnel', hp: 135, armor: 35, speed: .049, damage: 12, cost: 145, cooldown: 68, tier: 7, color: '#bc9869', note: 'Burrows beneath the outer field before surfacing.' },
  coil: { name: 'Springwheel', kind: 'spring', hp: 125, armor: 0, speed: .043, damage: 13, cost: 140, cooldown: 55, tier: 7, color: '#e4a8d1', note: 'Hops low obstacles repeatedly with time to recharge.' },
  titan: { name: 'Foundry Walker', kind: 'boss', hp: 490, armor: 105, speed: .021, damage: 79, cost: 240, cooldown: 115, tier: 9, color: '#d17b61', note: 'Crushes defenses and ejects a fast droid when damaged.' },
  rivet: { name: 'Loose Rivet', kind: 'runner', hp: 52, armor: 0, speed: .078, damage: 8, cost: 38, cooldown: 12, tier: 3, color: '#f1d29d', note: 'Very fast and fragile. Watch for it behind heavy machines.' },
} satisfies Record<string, RaiderSpec>
export type RaiderId = keyof typeof raiders
export const raiderIds = Object.keys(raiders) as RaiderId[]
