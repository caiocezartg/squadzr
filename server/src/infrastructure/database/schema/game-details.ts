import { sql } from 'drizzle-orm'
import { date, integer, jsonb, pgTable, text, uuid, varchar } from 'drizzle-orm/pg-core'
import type { GameFacet, GameScreenshot } from '@domain/entities/game.entity'
import { games } from './games'

// The Game Page details (#230), 1:1 with `games` and apart from it: every Game
// read selects the whole `games` row, so these lists would load on every search
// and board read. A Game has no row until a Catalog Import details it.
export const gameDetails = pgTable('game_details', {
  gameId: uuid('game_id')
    .primaryKey()
    .references(() => games.id, { onDelete: 'cascade' }),
  summary: text('summary'),
  releaseDate: date('release_date', { mode: 'string' }),
  developers: text('developers').array().notNull(),
  gameModes: jsonb('game_modes').$type<GameFacet[]>().notNull(),
  perspectives: jsonb('perspectives').$type<GameFacet[]>().notNull(),
  screenshots: jsonb('screenshots').$type<GameScreenshot[]>().notNull(),
  // A YouTube video id is 11 characters.
  trailerVideoId: varchar('trailer_video_id', { length: 11 }),
  officialSiteUrl: text('official_site_url'),
  steamUrl: text('steam_url'),
  // IGDB ids, not references: a similar game may not be in the catalog.
  similarIgdbIds: integer('similar_igdb_ids').array().notNull(),
  // The similar games the last Catalog Import ranked, as `games` ids, best first.
  similarGameIds: uuid('similar_game_ids')
    .array()
    .notNull()
    .default(sql`'{}'::uuid[]`),
})

export type GameDetailsRow = typeof gameDetails.$inferSelect
