import type { Metadata } from 'next'
import { connection } from 'next/server'
import { getLocale } from 'next-intl/server'
import { CTABanner } from '@/components/landing/cta-banner'
import { FAQSection } from '@/components/landing/faq-section'
import { HeroSection } from '@/components/landing/hero-section'
import { HowItWorks } from '@/components/landing/how-it-works'
import { LandingFooter } from '@/components/landing/landing-footer'
import { LandingNav } from '@/components/landing/landing-nav'
import { PopularGames } from '@/components/landing/popular-games'
import { LandingJsonLd } from '@/components/seo/json-ld'
import { MotionProvider } from '@/components/ui/motion-provider'
import { loadPopularGames } from '@/lib/server/games'
import { landingMetadata } from '@/lib/site-metadata'

/** The landing's metadata in the language of its URL: `/` in English, `/pt-br` in Portuguese. */
export async function generateMetadata(): Promise<Metadata> {
  return landingMetadata(await getLocale())
}

/**
 * The landing. The games come from the server, and every section renders in the server HTML, so the
 * headline, copy and calls to action show before any script runs. The viewer's session reaches the
 * sections through the root layout's session provider, which the server seeds.
 */
export default async function LandingPage() {
  // The landing renders per request. Waiting for the request first keeps Next from rendering it at build
  // time, when the games API is not running.
  await connection()
  const { games } = await loadPopularGames()

  return (
    <>
      <LandingJsonLd />
      <MotionProvider>
        <LandingNav />
        <HeroSection />
        <PopularGames games={games} />
        <HowItWorks />
        <FAQSection />
        <CTABanner />
        <LandingFooter />
      </MotionProvider>
    </>
  )
}
