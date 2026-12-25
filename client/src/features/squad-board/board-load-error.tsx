import { useTranslations } from 'next-intl'
import { LoadError } from '@/components/ds/load-error'

export function BoardLoadError({ onRetry }: { readonly onRetry: () => void }) {
  const t = useTranslations('squads.page')

  return <LoadError message={t('loadError')} retryLabel={t('retry')} onRetry={onRetry} />
}
