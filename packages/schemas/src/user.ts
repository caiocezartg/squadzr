import { z } from 'zod'
import { isoDateTimeSchema } from './date'
import { gameSummarySchema } from './game'

export const userSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.email(),
  image: z.string().nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
})

export type UserDto = z.infer<typeof userSchema>

export const userResponseSchema = z.object({ user: userSchema })

// `DELETE /api/users/me` names the account the person confirmed. The session cookie is shared by every tab,
// so another one may have signed in as someone else meanwhile, and that account must not be deleted.
export const deleteAccountQuerySchema = z.object({ expectedUserId: z.string().min(1) })

// An account that was not deleted answers an error instead.
export const deleteAccountResponseSchema = z.object({ success: z.literal(true) })

export type DeleteAccountResponse = z.infer<typeof deleteAccountResponseSchema>

// Player Profile: what anyone may read about a person. It is public, so it never carries
// the email, the verification flag, the Discord id or the list of Squads they played.
export const PROFILE_TOP_GAMES_LIMIT = 5

export const profileGameSchema = gameSummarySchema.pick({
  id: true,
  name: true,
  slug: true,
  coverUrl: true,
  coverThumbUrl: true,
})

export type ProfileGameDto = z.infer<typeof profileGameSchema>

export const playerProfileParamsSchema = z.object({ id: z.string().min(1).max(255) })

export const playerProfileSchema = z.object({
  id: z.string(),
  name: z.string(),
  image: z.string().nullable(),
  memberSince: isoDateTimeSchema,
  completedSquads: z.number().int().nonnegative(),
  gamesPlayed: z.number().int().nonnegative(),
  lastSquad: z.object({ game: profileGameSchema, readyAt: isoDateTimeSchema }).nullable(),
  topGames: z
    .array(z.object({ game: profileGameSchema, squads: z.number().int().positive() }))
    .max(PROFILE_TOP_GAMES_LIMIT),
})

export type PlayerProfileDto = z.infer<typeof playerProfileSchema>

export const playerProfileResponseSchema = z.object({ profile: playerProfileSchema })
