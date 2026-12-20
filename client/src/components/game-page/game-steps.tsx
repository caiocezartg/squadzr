import { useTranslations } from 'next-intl'
import { StepCopy, StepNumeral, type HowItWorksStep } from '@/components/landing/how-it-works-step'
import { SectionEyebrow } from '@/components/landing/section-eyebrow'

/**
 * A Game Page's "How it works": the landing's three steps, with its label, title and copy, as three
 * cards in a row from 1024px and stacked below. It has no motion, so it is final in the server HTML.
 */
export function GameSteps() {
  const t = useTranslations('landing.howItWorks')
  const steps = t.raw('steps') as readonly HowItWorksStep[]

  return (
    <section className="bg-menu px-4 py-20 sm:px-6 sm:py-28">
      <div className="mx-auto flex max-w-310 flex-col gap-10 sm:gap-14">
        <div className="flex flex-col gap-3.5">
          <SectionEyebrow>{t('label')}</SectionEyebrow>
          <h2 className="type-panel-title text-balance sm:text-[56px]">{t('title')}</h2>
        </div>
        <ol className="grid gap-2 lg:grid-cols-3">
          {steps.map((step, index) => (
            <li key={step.title} className="bg-panel flex flex-col gap-8 p-6 sm:p-8">
              <StepNumeral index={index} lit={false} className="text-[72px] sm:text-[88px]" />
              <StepCopy step={step} />
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
