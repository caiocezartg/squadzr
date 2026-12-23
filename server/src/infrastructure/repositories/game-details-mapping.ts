import type { GameDetails, StoredGameDetails } from '@domain/entities/game.entity'
import type { GameDetailsRow } from '@infrastructure/database/schema/game-details'

export function mapDetailsRow(row: GameDetailsRow): StoredGameDetails {
  return {
    summary: row.summary,
    releaseDate: row.releaseDate,
    developers: row.developers,
    gameModes: row.gameModes,
    perspectives: row.perspectives,
    screenshots: row.screenshots,
    trailerVideoId: row.trailerVideoId,
    links: { officialSite: row.officialSiteUrl, steam: row.steamUrl },
    similarIgdbIds: row.similarIgdbIds,
    similarGameIds: row.similarGameIds,
  }
}

/**
 * Every column the source fills, so a replace overwrites what it dropped. The
 * ranked similar games are not among them: the ranking alone writes them.
 */
export function toDetailsColumns(
  details: GameDetails
): Omit<GameDetailsRow, 'gameId' | 'similarGameIds'> {
  return {
    summary: details.summary,
    releaseDate: details.releaseDate,
    developers: [...details.developers],
    gameModes: [...details.gameModes],
    perspectives: [...details.perspectives],
    screenshots: [...details.screenshots],
    trailerVideoId: details.trailerVideoId,
    officialSiteUrl: details.links.officialSite,
    steamUrl: details.links.steam,
    similarIgdbIds: [...details.similarIgdbIds],
  }
}
