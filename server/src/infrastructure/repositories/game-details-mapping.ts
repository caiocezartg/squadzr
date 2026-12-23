import type { GameDetails } from '@domain/entities/game.entity'
import type { GameDetailsRow } from '@infrastructure/database/schema/game-details'

export function mapDetailsRow(row: GameDetailsRow): GameDetails {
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
  }
}

/** Every column but the key, so a replace overwrites what the source dropped. */
export function toDetailsColumns(details: GameDetails): Omit<GameDetailsRow, 'gameId'> {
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
