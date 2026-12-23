import type { Metadata, Viewport } from 'next'
import { Hedvig_Letters_Serif, Schibsted_Grotesk } from 'next/font/google'
import './globals.css'

const display = Hedvig_Letters_Serif({ subsets: ['latin', 'latin-ext'], weight: '400', variable: '--display', display: 'swap' })
const text = Schibsted_Grotesk({ subsets: ['latin', 'latin-ext'], variable: '--text', display: 'swap' })
const url = process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3210')

export const metadata: Metadata = {
  metadataBase: new URL(url),
  title: 'Aurora Window: what the planet is doing right now',
  description: 'Live aurora, rain, internet drops, electricity and air on one globe. See the top answer for each, replay the last day, and watch any sky from a garden or a window.',
  alternates: { canonical: '/' },
  openGraph: { title: 'Aurora Window', description: 'What the planet is doing right now, and the best sky to sit under tonight.', type: 'website', images: ['/og.jpg'] },
  twitter: { card: 'summary_large_image' },
}
export const viewport: Viewport = { themeColor: '#04080f', width: 'device-width', initialScale: 1, viewportFit: 'cover' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="en" className={`${display.variable} ${text.variable}`}><body>{children}</body></html>)
}
