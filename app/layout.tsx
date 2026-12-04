import type { Metadata } from 'next'
import { arcadeName } from '../lib/brand'
import './globals.css'

export const metadata: Metadata = {
  title: { default: arcadeName, template: `%s · ${arcadeName}` },
  description: 'Play Classic and Transfer Durak online with friends or practice against bots.',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>
}
