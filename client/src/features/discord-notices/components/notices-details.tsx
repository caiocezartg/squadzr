import { useTranslations } from 'next-intl'

const CASES = ['completed', 'host', 'closed'] as const

/** What the bot sends and how to remove it, closed until the person asks. */
export function NoticesDetails() {
  const t = useTranslations('settings.notices.details')

  return (
    <details className="text-text-3 col-span-full text-sm">
      <summary className="text-text-2 hover-fine:text-text focus-visible:outline-mint w-max cursor-pointer list-none py-1.5 underline decoration-[#5f626b] underline-offset-4 outline-none focus-visible:outline-2 [&::-webkit-details-marker]:hidden">
        {t('summary')}
      </summary>
      <ul className="mt-1.5 mb-2 list-disc pl-4.5 leading-[1.75]">
        {CASES.map((sent) => (
          <li key={sent}>{t(sent)}</li>
        ))}
      </ul>
      <p className="text-muted text-[13px]/5.25">{t('removal')}</p>
    </details>
  )
}
