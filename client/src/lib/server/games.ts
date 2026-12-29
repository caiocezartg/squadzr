import 'server-only'
import { cache } from 'react'
import {
  gameBySlugResponseSchema,
  popularGamesResponseSchema,
  type GameBySlugResponse,
  type PopularGamesResponse,
} from '@squadzr/schemas'
import { ApiClientError, ApiContractError } from '@/lib/api-contract'
import { describeError } from '@/lib/safe-error'
import type { PopularGame } from '@/types'
import { serverApi, type RequestPolicy } from './api'

// The read is small and public, so a slow Fastify gets the same short wait as the session read.
const GAMES_TIMEOUT_MS = 2_000

/**
 * Every game read here is public, so the call sends no cookie, and Next shares its response between
 * visitors and revalidates it every five minutes.
 */
const PUBLIC_GAMES: RequestPolicy = { credentials: 'anonymous', caching: 'revalidated' }

/** How many popular games have an indexable Game Page: the ones the sitemap lists. */
export const INDEXABLE_GAME_LIMIT = 20

function fetchPopularGames(path: string): Promise<PopularGamesResponse> {
  return serverApi.get(path, popularGamesResponseSchema, PUBLIC_GAMES, {
    timeoutMs: GAMES_TIMEOUT_MS,
  })
}

/**
 * The games the landing shows: the total of Listed Games and the games with the most Open Squads. A
 * failed read renders the landing without games, as the browser did; a 2xx whose body breaks the
 * contract throws.
 */
export async function loadPopularGames(): Promise<PopularGamesResponse> {
  try {
    return await fetchPopularGames('/api/games/popular')
  } catch (error) {
    if (error instanceof ApiContractError && error.status < 300) throw error

    console.error(
      'Popular games read failed; the landing renders without games:',
      describeError(error)
    )
    return { totalGames: 0, games: [] }
  }
}

/**
 * The games whose Game Pages are indexable: the first `INDEXABLE_GAME_LIMIT` of the popular list,
 * which the API ranks among Listed Games only. A longer answer is cut to the limit. `null` when the
 * read failed in any way (an error status, a timeout, a body that breaks the contract), logged: no
 * Game Page can then be confirmed popular. `generateMetadata` shares one read per request.
 */
export const loadIndexableGames = cache(async (): Promise<readonly PopularGame[] | null> => {
  try {
    const { games } = await fetchPopularGames(
      `/api/games/popular?limit=${String(INDEXABLE_GAME_LIMIT)}`
    )
    return games.slice(0, INDEXABLE_GAME_LIMIT)
  } catch (error) {
    console.error('Indexable games read failed; no Game Page is indexable:', describeError(error))
    return null
  }
})

/** A 404 from the API, whatever its body: the slug names no Listed Game. */
function isNotFound(error: unknown): boolean {
  return (
    (error instanceof ApiClientError || error instanceof ApiContractError) && error.status === 404
  )
}

/**
 * The Listed Game a Game Page shows, with its Open Squad count and, once an import has read them,
 * its details, or `null` when the slug names no Listed Game (unknown or delisted: the API answers
 * 404). Any other failure, such as an error status, a timeout or a broken body, throws, so the page
 * answers an error and never a 404 that would tell a search engine the page is gone. The caller
 * passes a slug that passed `isGamePageSlug`. `generateMetadata` and the page share one read per
 * request.
 */
export const loadGameBySlug = cache(async (slug: string): Promise<GameBySlugResponse | null> => {
  try {
    return await serverApi.get(`/api/games/slug/${slug}`, gameBySlugResponseSchema, PUBLIC_GAMES, {
      timeoutMs: GAMES_TIMEOUT_MS,
    })
  } catch (error) {
    if (isNotFound(error)) return null
    throw error
  }
})
