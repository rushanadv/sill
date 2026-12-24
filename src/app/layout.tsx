import type { Metadata, Viewport } from 'next'
import { Hedvig_Letters_Serif, Mynerve, Schibsted_Grotesk } from 'next/font/google'
import './globals.css'

const display = Hedvig_Letters_Serif({ subsets: ['latin', 'latin-ext'], weight: '400', variable: '--display', display: 'swap' })
const text = Schibsted_Grotesk({ subsets: ['latin', 'latin-ext'], variable: '--text', display: 'swap' })
const hand = Mynerve({ subsets: ['latin', 'latin-ext'], weight: '400', variable: '--hand', display: 'swap' })
const url = process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3210')

export const metadata: Metadata = {
  metadataBase: new URL(url),
  title: 'Sill: the sky over you, right now',
  description: 'See the real sky over your city from a window or a garden, with every satellite above you, or look out in any city on Earth.',
  alternates: { canonical: '/' },
  openGraph: { title: 'Sill', description: 'The real sky over your city, and every satellite above you.', type: 'website', images: ['/og.jpg'] },
  twitter: { card: 'summary_large_image' },
}
export const viewport: Viewport = { themeColor: '#04080f', width: 'device-width', initialScale: 1, viewportFit: 'cover' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="en" className={`${display.variable} ${text.variable} ${hand.variable}`}><body>{children}</body></html>)
}
