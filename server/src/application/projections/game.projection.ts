import type {
  CatalogGameDto,
  GameDetailsDto,
  GameDto,
  GameSummaryDto,
  PopularGameDto,
} from '@squadzr/schemas'
import type {
  CatalogGame,
  Game,
  GameSummary,
  PopularGame,
  SearchedGame,
} from '@domain/entities/game.entity'
import type { ResolvedGameDetails } from '@application/use-cases/game/get-game-by-slug.use-case'

/**
 * The domain `thumbnailUrl` travels as the contract's `coverThumbUrl`; both
 * Game DTOs are built from this one projection. Only the Squad's summary carries
 * `aliases`: the catalog's Game contract does not.
 */
export function toGameSummaryDto(game: GameSummary): GameSummaryDto {
  return {
    id: game.id,
    name: game.name,
    slug: game.slug,
    genres: game.genres.map(({ slug, name }) => ({ slug, name })),
    aliases: [...game.aliases],
    coverUrl: game.coverUrl,
    coverThumbUrl: game.thumbnailUrl,
  }
}

export function toGameDto(game: Game): GameDto {
  const { aliases: _aliases, ...summary } = toGameSummaryDto(game)
  return {
    ...summary,
    platforms: [...game.platforms],
    minPlayers: game.minPlayers,
    maxPlayers: game.maxPlayers,
    createdAt: game.createdAt.toISOString(),
    updatedAt: game.updatedAt.toISOString(),
  }
}

/** A Game Search result: the catalog Game plus its release year, absent without a date. */
export function toSearchedGameDto(game: SearchedGame): GameDto {
  return {
    ...toGameDto(game),
    ...(game.releaseYear !== null && { releaseYear: game.releaseYear }),
  }
}

export function toPopularGameDto({
  game,
  openSquadCount,
  topTags,
  isCanonicalForSlug,
}: PopularGame): PopularGameDto {
  return {
    game: toGameDto(game),
    openSquadCount,
    topTags: [...topTags],
    ...(isCanonicalForSlug !== undefined && { isCanonicalForSlug }),
  }
}

export function toCatalogGameDto({
  game,
  openSquadCount,
  isCanonicalForSlug,
}: CatalogGame): CatalogGameDto {
  return { game: toSearchedGameDto(game), openSquadCount, isCanonicalForSlug }
}

export function toGameDetailsDto(details: ResolvedGameDetails): GameDetailsDto {
  return {
    summary: details.summary,
    releaseDate: details.releaseDate,
    developers: [...details.developers],
    gameModes: details.gameModes.map(({ slug, name }) => ({ slug, name })),
    perspectives: details.perspectives.map(({ slug, name }) => ({ slug, name })),
    screenshots: details.screenshots.map(({ url, thumbUrl }) => ({ url, thumbUrl })),
    trailerVideoId: details.trailerVideoId,
    links: { officialSite: details.links.officialSite, steam: details.links.steam },
    similarGames: details.similarGames.map(({ name, slug, coverUrl }) => ({
      name,
      slug,
      coverUrl,
    })),
  }
}
