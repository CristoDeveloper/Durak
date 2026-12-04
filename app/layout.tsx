import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Durak — The classic card game',
  description: 'Play Classic and Transfer Durak online with friends or practice against bots.',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>
}
