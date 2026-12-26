import type { Metadata } from 'next'
import { Anton, Big_Shoulders, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google'
import { NextIntlClientProvider } from 'next-intl'
import { getLocale } from 'next-intl/server'
import type { ReactNode } from 'react'
import { Toaster } from 'sonner'
import { IconMotion } from '@/components/icons/icon-motion'
import { DocumentTitle } from '@/components/layout/document-title'
import { QueryProvider } from '@/components/layout/query-provider'
import { RealtimeUpdateNotice } from '@/components/layout/realtime-update-notice'
import { ClockProvider } from '@/hooks/use-clock'
import { SessionProvider } from '@/hooks/use-session'
import { getRequestSession } from '@/lib/server/session'
import { rootMetadata } from '@/lib/site-metadata'
import '../styles/globals.css'

// The design system's families (docs/design/reference.md, Typography): display, body, mono and hero.
const bigShoulders = Big_Shoulders({
  subsets: ['latin'],
  weight: ['700', '800', '900'],
  variable: '--font-big-shoulders',
  display: 'swap',
  // Next has no size-adjust metrics for this family, so it gets a manual fallback instead of one
  // generated from them (without it, every build warns).
  fallback: ['Impact', 'sans-serif'],
})

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-plus-jakarta-sans',
  display: 'swap',
})

const jetBrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
})

// The hero family: the landing's headline and count, and the Squad card's name and count. The board
// draws it on its first paint, so it loads here with the others rather than in the landing's layout.
const anton = Anton({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-anton',
  display: 'swap',
  fallback: ['Impact', 'sans-serif'],
})

const fontVariables = [bigShoulders, plusJakartaSans, jetBrainsMono, anton]
  .map((font) => font.variable)
  .join(' ')

export async function generateMetadata(): Promise<Metadata> {
  return rootMetadata(await getLocale())
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  // The locale comes from the request (a public page's URL, else the cookie, then Accept-Language),
  // so the first render, the page's language and every date agree before any script runs.
  const locale = await getLocale()
  // The session is read once per request and seeded into the client, so the first render already
  // knows the viewer.
  const session = await getRequestSession()

  return (
    <html lang={locale} className={fontVariables}>
      <body>
        <SessionProvider initialSession={session}>
          {/* The provider inherits the locale, messages and request time from src/i18n/request.ts. */}
          <NextIntlClientProvider>
            <ClockProvider>
              <QueryProvider>
                {children}
                {/* Eager, so an error toast shows on the first failure instead of waiting for a chunk. */}
                <Toaster theme="dark" position="top-center" richColors />
                <DocumentTitle />
                <IconMotion />
                <RealtimeUpdateNotice />
              </QueryProvider>
            </ClockProvider>
          </NextIntlClientProvider>
        </SessionProvider>
      </body>
    </html>
  )
}
