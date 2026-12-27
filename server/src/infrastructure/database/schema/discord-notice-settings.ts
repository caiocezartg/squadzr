import { sql } from 'drizzle-orm'
import { boolean, check, pgTable, text, timestamp } from 'drizzle-orm/pg-core'
import {
  DISCORD_NOTICES_DISABLED_REASONS,
  localeSchema,
  type DiscordNoticesDisabledReason,
  type Locale,
} from '@squadzr/schemas'
import { user } from './auth'

const sqlList = (values: readonly string[]) =>
  sql.raw(values.map((value) => `'${value}'`).join(', '))

// One row per person who ever turned Discord Notices on, removed with their account. The language is
// stored because a notice is written with nobody's browser around to ask.
export const discordNoticeSettings = pgTable(
  'discord_notice_settings',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => user.id, { onDelete: 'cascade' }),
    enabled: boolean('enabled').notNull(),
    locale: text('locale').$type<Locale>().notNull(),
    dmChannelId: text('dm_channel_id').notNull(),
    disabledAt: timestamp('disabled_at', { withTimezone: true }),
    disabledReason: text('disabled_reason').$type<DiscordNoticesDisabledReason>(),
  },
  (table) => ({
    localeInEnum: check(
      'discord_notice_settings_locale_in_enum',
      sql`${table.locale} IN (${sqlList(localeSchema.options)})`
    ),
    reasonInEnum: check(
      'discord_notice_settings_disabled_reason_in_enum',
      sql`${table.disabledReason} IN (${sqlList(DISCORD_NOTICES_DISABLED_REASONS)})`
    ),
    // Notices that are off say when and why; notices that are on say neither.
    disabledStated: check(
      'discord_notice_settings_disabled_stated',
      sql`${table.enabled} = (${table.disabledAt} IS NULL) AND ${table.enabled} = (${table.disabledReason} IS NULL)`
    ),
  })
)
