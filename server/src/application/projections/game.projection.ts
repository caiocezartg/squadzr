import type { GameDto, GameSummaryDto, PopularGameDto } from '@squadzr/schemas'
import type { Game, GameSummary, PopularGame } from '@domain/entities/game.entity'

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
