import type { Metadata } from 'next'
import { arcadeName } from '../lib/brand'
import './globals.css'

export const metadata: Metadata = {
  title: { default: arcadeName, template: `%s · ${arcadeName}` },
  description: 'Play Durak online or defend a solarpunk greenhouse in Briarwatch.',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>
}
