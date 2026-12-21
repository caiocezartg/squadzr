import { LayoutGrid } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ds/button'
import type { HowItWorksStep } from '@/components/landing/how-it-works-step'
import { SectionEyebrow } from '@/components/landing/section-eyebrow'
import { PublicPageHeader } from '@/components/layout/public-page-header'
import { LINK_CLASSES, withContactLink } from '@/components/legal/contact-link'
import { PublicPageJsonLd } from '@/components/seo/json-ld'
import { AboutRules } from './about-rules'
import { AboutParagraph, AboutSection } from './about-section'
import { AboutSteps } from './about-steps'

const IGDB_URL = 'https://www.igdb.com'

/**
 * The page's opening: the one H1 ("About Squadzr", its first word as the mint eyebrow), what Squadzr is
 * in a sentence, and the way to the board.
 */
function AboutHero() {
  const t = useTranslations('about')

  return (
    <section className="px-4 pt-12 pb-14 sm:px-6 sm:pt-20 sm:pb-20">
      <div className="mx-auto flex max-w-310 flex-col items-start gap-6">
        <h1 className="flex flex-col gap-4">
          {t.rich('title', {
            lead: (chunks) => <SectionEyebrow>{chunks}</SectionEyebrow>,
            name: (chunks) => <span className="type-section-title text-text">{chunks}</span>,
          })}
        </h1>
        <p className="text-text-2 max-w-[60ch] text-[17px]/[1.6] sm:text-lg/[1.6]">{t('lead')}</p>
        <Button href="/squads" size="lg" full icon={<LayoutGrid />} className="mt-2 sm:w-auto">
          {t('exploreSquads')}
        </Button>
      </div>
    </section>
  )
}

/**
 * The About page: what Squadzr is, who it is for and which games, how it works, its rules, the notice
 * that it is not Discord with the IGDB credit, and the contact address. Every section opens with its
 * fact and the whole page is static, so it renders in the server HTML in the language of its URL. The
 * legal layout adds the footer below.
 */
export function AboutPage() {
  const t = useTranslations('about')
  const steps = t.raw('howItWorks.steps') as readonly HowItWorksStep[]

  return (
    <>
      <PublicPageJsonLd />
      <PublicPageHeader />
      <main className="break-words">
        <AboutHero />
        <AboutSection index={0} title={t('audience.title')}>
          <AboutParagraph>{t('audience.text')}</AboutParagraph>
        </AboutSection>
        <AboutSection index={1} title={t('howItWorks.title')}>
          <AboutParagraph>{t('howItWorks.summary')}</AboutParagraph>
          <AboutSteps steps={steps} />
        </AboutSection>
        <AboutSection index={2} title={t('rules.title')}>
          <AboutRules />
        </AboutSection>
        <AboutSection index={3} title={t('credits.title')}>
          <AboutParagraph>{t('credits.notAffiliated')}</AboutParagraph>
          <AboutParagraph>
            {t.rich('credits.igdb', {
              igdb: (chunks) => (
                <a href={IGDB_URL} target="_blank" rel="noreferrer" className={LINK_CLASSES}>
                  {chunks}
                </a>
              ),
            })}
          </AboutParagraph>
        </AboutSection>
        <AboutSection index={4} title={t('contact.title')}>
          <AboutParagraph>{withContactLink(t.raw('contact.text') as string)}</AboutParagraph>
        </AboutSection>
      </main>
    </>
  )
}
