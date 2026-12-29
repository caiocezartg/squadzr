import { useLocale, useTranslations } from 'next-intl'
import { LEGAL_PATHS } from '@/components/legal/legal'
import { localizedPath } from '@/i18n/public-paths'

const GROUPS = {
  removed: ['profile', 'memberships', 'hosted'],
  kept: ['notifications', 'records', 'logs', 'backups'],
} as const

/** What goes and what stays. The policy opens in a new tab, so the dialog is still here after it. */
export function DeletionConsequences() {
  const t = useTranslations('settings.deleteAccount')
  const locale = useLocale()

  return (
    <div className="text-text-3 flex flex-col gap-4 pt-4 text-sm/5.25">
      <section>
        <h3 className="text-text font-semibold">{t('removed.title')}</h3>
        <ul className="mt-1 list-disc space-y-0.5 pl-4.5">
          {GROUPS.removed.map((item) => (
            <li key={item}>{t(`removed.${item}`)}</li>
          ))}
        </ul>
      </section>
      <section>
        <h3 className="text-text font-semibold">{t('kept.title')}</h3>
        <ul className="mt-1 list-disc space-y-0.5 pl-4.5">
          {GROUPS.kept.map((item) => (
            <li key={item}>{t(`kept.${item}`)}</li>
          ))}
        </ul>
      </section>
      <p>{t('bot')}</p>
      <p>
        {t.rich('policy', {
          link: (chunks) => (
            <a
              href={localizedPath(LEGAL_PATHS.privacy, locale)}
              target="_blank"
              rel="noreferrer"
              className="text-text-2 hover-fine:text-text focus-visible:outline-mint underline underline-offset-4 outline-none focus-visible:outline-2"
            >
              {chunks}
            </a>
          ),
        })}
      </p>
    </div>
  )
}
