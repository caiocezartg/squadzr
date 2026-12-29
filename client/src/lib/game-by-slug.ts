import { gameBySlugResponseSchema } from '@squadzr/schemas'
import { isGamePageSlug } from '@/i18n/public-paths'
import { api } from '@/lib/api'
import { describeError } from '@/lib/safe-error'
import type { Game } from '@/types'

/** How long the create dialog waits for its game before it opens without one. */
const GAME_READ_TIMEOUT_MS = 4_000

/**
 * The Listed Game a slug names, read by the browser, or `null` when there is none to use: a slug
 * outside the API's contract (which is never sent), an unknown one, or a read that failed or took too
 * long. It never throws, since the caller can always go on without a game.
 */
export async function readGameBySlug(slug: string): Promise<Game | null> {
  if (!isGamePageSlug(slug)) return null

  try {
    const { game } = await api.get(
      `/api/games/slug/${slug}`,
      gameBySlugResponseSchema,
      AbortSignal.timeout(GAME_READ_TIMEOUT_MS)
    )
    return game.game
  } catch (error) {
    console.error('The game to create a Squad for could not be read:', describeError(error))
    return null
  }
}
