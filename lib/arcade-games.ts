import { durakPath } from './brand'

export const arcadeGames = [
  { id: 'durak', name: 'Durak', href: durakPath },
  { id: 'chess', name: 'Chess', href: '/chess' },
  { id: 'briarwatch', name: 'Briarwatch', href: '/briarwatch', cover: '/briar/cover.webp' },
] as const
