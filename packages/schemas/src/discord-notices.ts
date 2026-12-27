import { z } from 'zod'
import { localeSchema } from './locale'

// Why Discord Notices are off: the person turned them off, or Discord refused a direct message.
export const DISCORD_NOTICES_DISABLED_REASONS = ['user', 'refused'] as const

export type DiscordNoticesDisabledReason = (typeof DISCORD_NOTICES_DISABLED_REASONS)[number]

// `available` is false when this server sends no Discord Notices; `installUrl` is then `null`.
// `disabledReason` is `null` while notices are on and for a person who never turned them on.
export const discordNoticesStatusSchema = z.object({
  available: z.boolean(),
  enabled: z.boolean(),
  disabledReason: z.enum(DISCORD_NOTICES_DISABLED_REASONS).nullable(),
  // Where the person adds the bot to their Discord account. The client appends its own `state`.
  installUrl: z.url().nullable(),
})

export type DiscordNoticesStatusDto = z.infer<typeof discordNoticesStatusSchema>

// `code` is what Discord returned after an install; turning notices back on sends none.
export const enableDiscordNoticesInputSchema = z.object({
  locale: localeSchema,
  code: z.string().min(1).max(512).optional(),
})

export type EnableDiscordNoticesInput = z.infer<typeof enableDiscordNoticesInputSchema>

export const discordNoticesLocaleInputSchema = z.object({ locale: localeSchema })

export type DiscordNoticesLocaleInput = z.infer<typeof discordNoticesLocaleInputSchema>
