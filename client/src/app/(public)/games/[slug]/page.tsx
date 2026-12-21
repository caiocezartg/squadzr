import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { GamePage } from '@/components/game-page/game-page'
import { loadGamePageMetadata } from '@/components/game-page/game-page-metadata'
import { isGamePageSlug } from '@/i18n/public-paths'
import { loadGameBySlug } from '@/lib/server/games'
import type { PopularGame } from '@/types'

interface GamePageRouteProps {
  readonly params: Promise<{ slug: string }>
}

/**
 * The Listed Game the URL names. A slug outside the contract answers the app's 404 without asking the
 * API, which would answer 400; a slug the API knows no Listed Game for (unknown or delisted) answers
 * it too. Any other failed read throws, so the page answers an error, never a 404.
 */
async function readRouteGame(params: GamePageRouteProps['params']): Promise<PopularGame> {
  const { slug } = await params
  if (!isGamePageSlug(slug)) notFound()
  const entry = await loadGameBySlug(slug)
  if (!entry) notFound()
  return entry
}

/** The Game Page's metadata in the language of its URL: `/games/<slug>` in English, `/pt-br/games/<slug>` in Portuguese. */
export async function generateMetadata({ params }: GamePageRouteProps): Promise<Metadata> {
  return loadGamePageMetadata(await readRouteGame(params))
}

/**
 * A Game Page, rendered on the server. The game is read before anything renders, so an unknown slug
 * answers with the 404 status. The read is shared with the metadata and revalidated every five
 * minutes; the HTML renders per request, like every page, for the session and the language.
 */
export default async function GamePageRoute({ params }: GamePageRouteProps) {
  return <GamePage entry={await readRouteGame(params)} />
}
