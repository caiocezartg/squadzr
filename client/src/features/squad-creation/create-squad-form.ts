import { z } from 'zod'
import { createRoomInputSchema, type Platform } from '@squadzr/schemas'
import type { Game } from '@/types'

export const formSchema = createRoomInputSchema.extend({
  gameId: z.uuid(),
})

export type FormInput = z.input<typeof formSchema>
export type FormValues = z.output<typeof formSchema>

/** The wizard's steps, in order. */
export const STEPS = ['game', 'details', 'discord'] as const
export type Step = (typeof STEPS)[number]

/** The fields step 2 owns; "Continue" validates exactly these. */
export const DETAIL_FIELDS = ['platform', 'name', 'maxPlayers', 'tags', 'language'] as const

/** The longest a Squad name may be, as the contract states it. */
export const NAME_MAX_LENGTH = formSchema.shape.name.maxLength ?? 30

// The Game Pages state the same limits and starting size, so they live with the shared helpers.
export { PLAYER_LIMITS, defaultPlayers } from '@/lib/squad-size'

/** The platform a new Squad of the game starts from: its only platform, or none until the host picks one. */
export function defaultPlatform(game: Game): Platform | null {
  return game.platforms.length === 1 ? (game.platforms[0] ?? null) : null
}

/**
 * Whether the form still lacks a platform: a game that has platforms needs one chosen, and a game
 * that has none takes none. The shared contract cannot say it, because it depends on the game.
 */
export function platformMissing(game: Game, platform: Platform | null | undefined): boolean {
  return game.platforms.length > 0 && !platform
}
