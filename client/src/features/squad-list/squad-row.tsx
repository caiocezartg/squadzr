import { useTranslations } from 'next-intl'
import { Tag } from '@/components/ds/tag'
import { AppLink } from '@/components/layout/app-link'
import { useSession } from '@/hooks/use-session'
import { languageBadgeKey } from '@/lib/language-badge'
import { lobbyHref } from '@/lib/squad-links'
import { cn } from '@/lib/utils'
import type { PublicSquad } from '@/types'
import { SquadCardRail } from './squad-card-rail'
import { useMemberArrival } from './use-member-arrival'
import { useSquadLabel } from './use-squad-label'
import { arrivingRail, viewerSeat } from './viewer-first-rail'

interface SquadRowProps {
  readonly squad: PublicSquad
  /** Runs the join workflow for a Squad the viewer has not joined. A member's row links to the Lobby. */
  readonly onJoin: () => void
  /** The join request is in flight, so the row ignores further clicks. */
  readonly isLoading: boolean
}

/**
 * The row lies on an opaque column ground, so the ring that parts its seats is that ground, and the
 * ground the row takes on hover, instead of the card's half see-through one.
 */
const ROW_CLASSES =
  'block w-full px-5 py-4.25 text-left text-text no-underline transition-colors duration-160 min-[901px]:px-6 ' +
  '[--color-squad-cut:var(--color-menu)] hover-fine:bg-raised-2 hover-fine:[--color-squad-cut:var(--color-raised-2)] ' +
  'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-mint'

/**
 * A Squad in a list of one game's Squads: its name, its language and platform chips, its seats and its
 * count. It names no game, and it follows the Squad card's rules: a link to the Lobby for a member, a button that
 * joins for an open Squad, and a disabled one for a full Squad the viewer has not joined.
 */
export function SquadRow({ squad, onJoin, isLoading }: SquadRowProps) {
  const label = useSquadLabel(squad)
  const isMember = squad.isMember === true
  const isFull = (squad.memberCount ?? 1) >= squad.maxPlayers && !isMember

  if (isMember) {
    return (
      <AppLink href={lobbyHref(squad.code)} aria-label={label} className={ROW_CLASSES}>
        <SquadRowBody squad={squad} />
      </AppLink>
    )
  }

  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={isFull || isLoading || undefined}
      aria-busy={isLoading || undefined}
      onClick={() => {
        if (!isFull && !isLoading) onJoin()
      }}
      className={cn(
        ROW_CLASSES,
        isFull ? 'cursor-not-allowed' : isLoading ? 'cursor-progress' : 'cursor-pointer'
      )}
    >
      <SquadRowBody squad={squad} />
    </button>
  )
}

function SquadRowBody({ squad }: { readonly squad: PublicSquad }) {
  const t = useTranslations()

  return (
    <>
      <span className="block text-[17px]/[1.3] font-extrabold wrap-break-word">{squad.name}</span>
      <span className="mt-2 flex flex-wrap items-center gap-1.5">
        <Tag variant="lang-glass" label={t(languageBadgeKey(squad.language))} />
        {squad.platform && (
          <Tag
            variant="platform-glass"
            platform={squad.platform}
            label={t(`platforms.${squad.platform}`)}
          />
        )}
      </span>
      <SquadRowSeats squad={squad} />
    </>
  )
}

/** The Squad's seats, as the card draws them, and its count. A player who joins pops into their seat. */
function SquadRowSeats({ squad }: { readonly squad: PublicSquad }) {
  const session = useSession()
  const members = squad.memberCount ?? 1
  const isMember = squad.isMember === true
  const arrival = useMemberArrival(members, isMember, true)
  const { rail, arriving } = arrivingRail(
    squad,
    members,
    isMember ? viewerSeat(session) : null,
    arrival?.from ?? null
  )

  return (
    <span className="mt-3 flex items-center justify-between gap-2.5">
      <SquadCardRail
        rail={rail}
        seat={isMember ? 'seated' : 'none'}
        hoverViewer={null}
        arriving={arriving}
        arrivalId={arrival?.id ?? null}
        size={36}
      />
      <span className="font-hero shrink-0 text-[27px] leading-none">
        <span
          key={arrival?.id ?? 0}
          className={cn(
            'inline-block',
            isMember && 'text-mint',
            arrival && 'motion-safe:animate-count-in'
          )}
        >
          {members}
        </span>
        <span className="text-text-3">/{squad.maxPlayers}</span>
      </span>
    </span>
  )
}
