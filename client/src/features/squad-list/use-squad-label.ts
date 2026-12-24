import { useTranslations } from 'next-intl'
import { languageBadgeKey } from '@/lib/language-badge'
import type { PublicSquad } from '@/types'

/** How a Squad reads out where its card or row is one control: its name, game, language, platform and seats. */
export function useSquadLabel(squad: PublicSquad): string {
  const t = useTranslations()
  const platform = squad.platform ? t(`platforms.${squad.platform}`) : null

  return t(platform ? 'squads.card.labelPlatform' : 'squads.card.label', {
    name: squad.name,
    game: squad.game.name,
    language: t(languageBadgeKey(squad.language)),
    platform: platform ?? '',
    members: squad.memberCount ?? 1,
    max: squad.maxPlayers,
  })
}
