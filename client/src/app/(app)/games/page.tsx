import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { GamesCatalogPage } from '@/features/games-catalog/page'

/** An app page like the Squad Board: one URL for both languages, whose canonical drops the filters. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('gamesCatalog')
  return { title: t('title'), alternates: { canonical: '/games' } }
}

/** The Games page. The browser reads the catalog, so a client navigation waits for no server read. */
export default function GamesPage() {
  return <GamesCatalogPage />
}
