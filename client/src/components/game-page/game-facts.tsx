import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { PLATFORM_LABELS } from '@squadzr/schemas'
import { Tag } from '@/components/ds/tag'
import { cn } from '@/lib/utils'
import type { PopularGame } from '@/types'

const COUNTER = 'type-counter text-[40px] sm:text-[48px]'

function Fact({
  label,
  className,
  children,
}: {
  readonly label: string
  readonly className?: string
  readonly children: ReactNode
}) {
  return (
    <div className={cn('bg-panel flex min-w-0 flex-col gap-3 p-4 sm:p-5', className)}>
      <dt className="type-label text-muted">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  )
}

/**
 * A Game Page's facts, from the catalog and the API: the Open Squads right now (mint when there are
 * some; with none, an invitation to open the first), the game's player count, its platforms and the
 * tags its Open Squads use most. A game with no platforms or no tags shows neither.
 */
export function GameFacts({ entry }: { readonly entry: PopularGame }) {
  const t = useTranslations('games.facts')
  const { game, openSquadCount, topTags } = entry
  const hasPlatforms = game.platforms.length > 0
  const players =
    game.minPlayers < game.maxPlayers
      ? `${String(game.minPlayers)}–${String(game.maxPlayers)}`
      : String(game.maxPlayers)

  return (
    <dl
      className={cn(
        'bg-line grid grid-cols-2 gap-px',
        hasPlatforms && 'sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)]'
      )}
    >
      <Fact label={t('open')}>
        <span className={cn(COUNTER, 'block', openSquadCount > 0 ? 'text-mint' : 'text-muted')}>
          {openSquadCount}
        </span>
        {openSquadCount === 0 && (
          <span className="text-text-3 mt-2 block text-[13px]/[1.4]">{t('openNone')}</span>
        )}
      </Fact>
      <Fact label={t('players')}>
        <span className={cn(COUNTER, 'text-text block')}>{players}</span>
      </Fact>
      {hasPlatforms && (
        <Fact label={t('platforms')} className="col-span-2 sm:col-span-1">
          <span className="flex flex-wrap gap-1.5">
            {game.platforms.map((platform) => (
              <Tag
                key={platform}
                variant="platform"
                size="md"
                platform={platform}
                label={PLATFORM_LABELS[platform]}
              />
            ))}
          </span>
        </Fact>
      )}
      {topTags.length > 0 && (
        <Fact label={t('tags')} className="col-span-full">
          <span className="flex flex-wrap gap-1.5">
            {topTags.map((tag) => (
              <Tag key={tag} variant="tag" size="md" label={tag} />
            ))}
          </span>
        </Fact>
      )}
    </dl>
  )
}
