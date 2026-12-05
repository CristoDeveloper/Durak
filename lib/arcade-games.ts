import { durakPath } from './brand'
export const arcadeGames = [
  { id:'durak',name:'Durak',href:durakPath },
  { id:'briarwatch',name:'Briarwatch',href:'/briarwatch',cover:'/_next/image?url=%2Fbriar%2Fcover.png&w=1920&q=75' },
] as const
export const briarwatch = arcadeGames[1]
