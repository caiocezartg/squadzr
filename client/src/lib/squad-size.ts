import { createRoomInputSchema } from '@squadzr/schemas'
import type { Game } from '@/types'

const playersSchema = createRoomInputSchema.shape.maxPlayers.unwrap()

/** The fewest and the most players a Squad may have, read from the contract. */
export const PLAYER_LIMITS = { min: playersSchema.minValue ?? 2, max: playersSchema.maxValue ?? 40 }

export function defaultPlayers(game: Pick<Game, 'maxPlayers'>): number {
  return Math.min(Math.max(game.maxPlayers, PLAYER_LIMITS.min), PLAYER_LIMITS.max)
}
