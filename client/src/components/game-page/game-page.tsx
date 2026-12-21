import { useLocale, useTranslations } from 'next-intl'
import { PublicPageHeader } from '@/components/layout/public-page-header'
import { GamePageJsonLd } from '@/components/seo/json-ld'
import { absoluteUrl } from '@/lib/site-metadata'
import type { PopularGame } from '@/types'
import { GameHero } from './game-hero'
import { gameMessageValues, gamePageBreadcrumbs } from './game-page-texts'
import { GameQuestions } from './game-questions'
import { GameSteps } from './game-steps'

/**
 * A Game Page: what Squadzr offers for one game, in the language of its URL, with every fact read
 * from the catalog and the Squad rules and every text from the `games` messages. The public pages'
 * header and the game's trail open it; the hero, "How it works" and the questions follow, and the
 * layout adds the footer. Nothing animates in, so the server HTML is the page as it shows.
 */
export function GamePage({ entry }: { readonly entry: PopularGame }) {
  const t = useTranslations('games')
  const locale = useLocale()
  const values = gameMessageValues(entry.game, locale, t)
  const crumbs = gamePageBreadcrumbs(entry.game, locale, t)

  return (
    <>
      <GamePageJsonLd
        breadcrumbs={crumbs.map((crumb) => ({ name: crumb.name, url: absoluteUrl(crumb.href) }))}
      />
      <PublicPageHeader />
      <main>
        <GameHero entry={entry} values={values} crumbs={crumbs} />
        <GameSteps />
        <GameQuestions values={values} openSquadCount={entry.openSquadCount} />
      </main>
    </>
  )
}
