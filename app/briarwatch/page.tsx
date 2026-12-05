import type { Metadata } from 'next'
import Briarwatch from '../briar/client'
import './briar.css'
export const metadata:Metadata={ title:'Briarwatch',description:'Defend a solarpunk greenhouse alone, in a duel, or side by side.' }
export default function BriarwatchPage(){return <Briarwatch/>}
