import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { SettingsPage } from '@/features/settings/page'

/** One person's page, so search engines keep it out. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings')
  return { title: t('title'), robots: { index: false, follow: false } }
}

/** The Settings page. The browser reads the notices, so a client navigation waits for no server read. */
export default function SettingsRoute() {
  return <SettingsPage />
}
