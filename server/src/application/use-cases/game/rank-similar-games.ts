import { gameSlugParamSchema } from '@squadzr/schemas'
import type { RankingGame, SimilarGamesRanking } from '@domain/entities/game.entity'
import { createEventLoopPacer } from './event-loop-pacer'
import { byPopularityThenId } from './popularity-order'
import {
  createSimilarityScorer,
  createValueTally,
  type PreparedCandidate,
  type SimilarityScorer,
} from './similarity-score'

/** How many of the best scores are stored: what an Open Squad can move up among. */
const SHORTLIST_SIZE = 10

/** The longest slice of work before yielding, well under the 50 ms the event loop may wait. */
const SLICE_MS = 25

/** A game a Game Page can link to, prepared for scoring. */
interface Candidate {
  readonly game: RankingGame
  readonly prepared: PreparedCandidate
}

/** The candidates that have the same genres, the most popular first. */
interface GenreGroup {
  readonly genres: readonly string[]
  readonly candidates: Candidate[]
}

/** Every game a Game Page can link to, by genres and by the source's id. */
interface Candidates {
  readonly byGenres: readonly GenreGroup[]
  readonly byIgdbId: ReadonlyMap<number, Candidate>
}

interface Scored {
  readonly game: RankingGame
  readonly score: number
}

/** A slug that passes the API's contract as it is; the contract trims, so a padded one does not. */
function canNameGamePage(slug: string): boolean {
  const parsed = gameSlugParamSchema.safeParse({ slug })
  return parsed.success && parsed.data.slug === slug
}

const genreSlugs = (game: RankingGame) => game.genres.map(({ slug }) => slug).sort()

/** The games a Game Page can link to: those that own their slug and have one that can name a page. */
async function prepareCandidates(
  listed: readonly RankingGame[],
  scorer: SimilarityScorer,
  pause: () => Promise<void>
): Promise<Candidates> {
  const takenSlugs = new Set<string>()
  const byGenres = new Map<string, GenreGroup>()
  const byIgdbId = new Map<number, Candidate>()

  // Most popular first: that is the order a group is scanned in, and of the
  // games that share a slug the first one owns it.
  for (const game of [...listed].sort(byPopularityThenId)) {
    if (!takenSlugs.has(game.slug) && canNameGamePage(game.slug)) {
      const candidate = { game, prepared: scorer.prepare(game) }
      const genres = genreSlugs(game)
      const key = genres.join()
      const group = byGenres.get(key) ?? { genres, candidates: [] }
      group.candidates.push(candidate)
      byGenres.set(key, group)
      if (game.igdbId !== null) byIgdbId.set(game.igdbId, candidate)
    }
    takenSlugs.add(game.slug)
    await pause()
  }

  return { byGenres: [...byGenres.values()], byIgdbId }
}

/** Best score first; ties go to the more popular, then the lowest id. */
function byScore(left: Scored, right: Scored): number {
  return right.score - left.score || byPopularityThenId(left.game, right.game)
}

/** Keeps the best scored offered to it, in order, without sorting all of them. */
function createShortlist(size: number) {
  const best: Scored[] = []
  /** Whether this score cannot get in, whatever game has it. */
  const rulesOut = (score: number) => score < (best[size - 1]?.score ?? -Infinity)

  return {
    rulesOut,
    offer(game: RankingGame, score: number): void {
      if (rulesOut(score)) return

      const entry = { game, score }
      let place = best.length
      while (place > 0 && byScore(entry, best[place - 1] as Scored) < 0) place -= 1
      best.splice(place, 0, entry)
      if (best.length > size) best.pop()
    },
    ids: (): string[] => best.map(({ game }) => game.id),
  }
}

/** The ids of the best candidates that share a genre with `reference`, never itself. */
function bestMatches(
  reference: RankingGame,
  similarIgdbIds: readonly number[],
  { byGenres, byIgdbId }: Candidates,
  scorer: SimilarityScorer
): string[] {
  const score = scorer.scoreAgainst({ ...reference, similarIgdbIds })
  const genres = new Set(reference.genres.map(({ slug }) => slug))
  const sharesAGenre = (slugs: readonly string[]) => slugs.some((slug) => genres.has(slug))
  const shortlist = createShortlist(SHORTLIST_SIZE)

  // The games the source names go first: they alone can beat their group's ceiling.
  const named = new Set<Candidate>()
  for (const igdbId of similarIgdbIds) {
    const candidate = byIgdbId.get(igdbId)
    if (!candidate || named.has(candidate)) continue
    named.add(candidate)
    if (candidate.game.id !== reference.id && sharesAGenre(genreSlugs(candidate.game))) {
      shortlist.offer(candidate.game, score.of(candidate.prepared))
    }
  }

  for (const group of byGenres) {
    if (!sharesAGenre(group.genres)) continue

    for (const candidate of group.candidates) {
      // The rest of the group is no more popular, so none of it can get in either.
      if (shortlist.rulesOut(score.ceiling(candidate.prepared))) break
      if (candidate.game.id !== reference.id && !named.has(candidate)) {
        shortlist.offer(candidate.game, score.of(candidate.prepared))
      }
    }
  }

  return shortlist.ids()
}

/**
 * Ranks the similar games of every Listed Game that has details, best first. It
 * pauses between games, so a long ranking never holds the event loop.
 *
 * @param listed every Listed Game.
 */
export async function rankSimilarGames(
  listed: readonly RankingGame[],
  pause: () => Promise<void> = createEventLoopPacer(SLICE_MS)
): Promise<SimilarGamesRanking[]> {
  const tally = createValueTally()
  for (const game of listed) {
    tally.add(game)
    await pause()
  }
  const scorer = createSimilarityScorer(tally)
  const candidates = await prepareCandidates(listed, scorer, pause)
  const rankings: SimilarGamesRanking[] = []

  for (const reference of listed) {
    const { id: gameId, similarIgdbIds } = reference
    if (similarIgdbIds !== null) {
      const similarGameIds = bestMatches(reference, similarIgdbIds, candidates, scorer)
      rankings.push({ gameId, similarGameIds })
    }
    await pause()
  }

  return rankings
}
