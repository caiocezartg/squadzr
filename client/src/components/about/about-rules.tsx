import { useTranslations } from 'next-intl'
import { ABOUT_RULES } from './about'

/**
 * The rules as a fact sheet: each term over its fact, whose value leads in large type, so the cell
 * reads as one sentence ("2 to 40 players per squad…") for a crawler and at a glance for a person. One
 * column below 640px, two from there and three from 1024px.
 */
export function AboutRules() {
  const t = useTranslations('about.rules')

  return (
    <dl className="bg-line grid gap-px sm:grid-cols-2 lg:grid-cols-3">
      {ABOUT_RULES.map((rule) => (
        <div key={rule} className="bg-panel flex flex-col gap-3 p-5 sm:p-6">
          <dt className="type-label text-muted">{t(`${rule}.term`)}</dt>
          <dd className="text-text-3 text-[15px]/[1.55]">
            {t.rich(`${rule}.fact`, {
              value: (chunks) => (
                <span className="font-display text-text mb-2 block text-[44px] leading-none font-black uppercase">
                  {chunks}
                </span>
              ),
            })}
          </dd>
        </div>
      ))}
    </dl>
  )
}
