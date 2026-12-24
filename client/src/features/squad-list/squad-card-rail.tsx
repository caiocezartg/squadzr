import type { CSSProperties } from 'react'
import { useTranslations } from 'next-intl'
import type { RailSlot } from '@squadzr/schemas'
import { Avatar } from '@/components/ds/avatar'
import { cn } from '@/lib/utils'
import { useFittingCircles } from './use-fitting-circles'
import type { CardRail, ViewerSeat, ViewerSeatMode } from './viewer-first-rail'

/** How far apart the seats of one arrival fill, and how long after a seat fills its outline throws. */
const ARRIVAL_STAGGER_MS = 250
const ARRIVAL_PING_MS = 120

/** A seat's fixed size in pixels, one of the avatar's. */
type SeatSize = 36 | 44

const SEAT_SIZES: Record<SeatSize, string> = { 36: 'size-9', 44: 'size-11' }
const SEAT_WIDTHS: Record<SeatSize, string> = { 36: 'w-9', 44: 'w-11' }

interface SquadCardRailProps {
  readonly rail: CardRail
  /** Where the viewer's seat is: drawn first for a member, folded until hover on an open card. */
  readonly seat: ViewerSeatMode
  /** Who opens into the folded seat of an open card on hover. */
  readonly hoverViewer: ViewerSeat | null
  /** The seats (indexes into `rail.slots`) a live arrival fills, in order. */
  readonly arriving: readonly number[]
  /** Restarts the arrival's animation for each new arrival. */
  readonly arrivalId: number | null
  /**
   * Draws the seats at one size at every width, for a rail on a ground of one colour. Each ring is thin
   * and each player's initials keep clear of the next seat. Without it the rail is the card's: 28px
   * seats, 36px when wide.
   */
  readonly size?: SeatSize
}

/**
 * The card's rail: the viewer's seat first (a member's, or the open card's folded one), then the
 * others' circles that fit whole, then `+N` for every seat the rail does not draw. On an open card's
 * hover the viewer's seat opens while the last circle folds, so the rail keeps its width and the `+N`
 * keeps its number: it counts seats, not people. The rail's 20px padding, taken back by its margins,
 * leaves the rings and the glow room inside its clip: the viewer seat's ring and the
 * arrival's outline both grow to about 18px past their circle before they fade.
 */
export function SquadCardRail({
  rail,
  seat,
  hoverViewer,
  arriving,
  arrivalId,
  size,
}: SquadCardRailProps) {
  const viewer = seat === 'seated' ? rail.viewer : seat === 'on-hover' ? hoverViewer : null
  const { railRef, shown } = useFittingCircles(rail.slots.length, rail.extra > 0, seat)
  // The circles that do not fit join the seats past the rail in the `+N`.
  const extra = rail.extra + (rail.slots.length - shown)

  return (
    <span
      ref={railRef}
      className="-my-5 -ml-5 flex min-w-0 flex-1 items-center overflow-hidden py-5 pr-0.5 pl-5"
    >
      {viewer && (
        <ViewerSeatCircle
          viewer={viewer}
          folded={seat === 'on-hover'}
          covered={size !== undefined && shown > 0}
          size={size}
        />
      )}
      {rail.slots.slice(0, shown).map((slot, index) => {
        const order = arriving.indexOf(index)
        return (
          <RailCircle
            key={order >= 0 ? `${index}:${arrivalId}` : index}
            slot={slot}
            first={index === 0 && !viewer}
            folds={seat === 'on-hover' && index === shown - 1}
            covered={size !== undefined && index < shown - 1}
            arrivalOrder={order >= 0 ? order : null}
            size={size}
          />
        )
      })}
      {extra > 0 && (
        <span className="ml-3.5 shrink-0 font-mono text-xs font-bold text-text-3">+{extra}</span>
      )}
    </span>
  )
}

/** The box that fits the avatar to its seat: at a fixed size they match, on the card 36px shrinks to 28px. */
function avatarFit(size: SeatSize | undefined): string {
  return size ? 'block size-full' : 'block size-9 origin-top-left scale-[0.7778] lg:scale-100'
}

/**
 * The viewer's seat: the size of the other circles and under the one after it like them, ringed in
 * mint and lit. Folded (an open card), it waits at zero width, with the 6px the next circle's overlap
 * takes back, and opens on hover, popping in and throwing a mint ring once; the folded seat is
 * decoration, so it is hidden from assistive tech.
 */
function ViewerSeatCircle({
  viewer,
  folded,
  covered,
  size,
}: {
  readonly viewer: ViewerSeat
  readonly folded: boolean
  readonly covered: boolean
  readonly size: SeatSize | undefined
}) {
  return (
    <span
      data-viewer-seat=""
      aria-hidden={folded || undefined}
      className={cn(
        'relative block shrink-0',
        folded
          ? 'mr-1.5 w-0 scale-40 opacity-0 transition-[width,margin-right,opacity,scale] [transition-duration:350ms,350ms,200ms,450ms] [transition-timing-function:var(--ease-out),var(--ease-out),ease,var(--ease-spring)] card-lit:mr-0 card-lit:w-7 card-lit:scale-100 card-lit:opacity-100 lg:card-lit:w-9'
          : size
            ? SEAT_WIDTHS[size]
            : 'w-7 lg:w-9'
      )}
    >
      <span
        data-rail-viewer-face=""
        className={cn(
          'relative block rounded-full shadow-[0_0_0_2px_var(--color-mint),0_0_0_4px_var(--color-squad-cut),0_0_14px_rgba(0,255,162,0.4)]',
          size ? SEAT_SIZES[size] : 'size-7 lg:size-9'
        )}
      >
        <span className={avatarFit(size)}>
          <ViewerFace viewer={viewer} labelled={!folded} covered={covered} size={size} />
        </span>
        {folded && (
          <span className="pointer-events-none absolute -inset-1.5 rounded-full border-2 border-mint opacity-0 motion-safe:card-lit:animate-card-viewer-ping" />
        )}
      </span>
    </span>
  )
}

function ViewerFace({
  viewer,
  labelled,
  covered,
  size = 36,
}: {
  readonly viewer: ViewerSeat
  readonly labelled: boolean
  readonly covered: boolean
  readonly size: SeatSize | undefined
}) {
  const t = useTranslations('squads.card')

  if (viewer.kind === 'you') {
    return (
      <span
        aria-hidden="true"
        className="flex size-full items-center justify-center rounded-full bg-mint text-xs font-extrabold text-mint-ink"
      >
        {t('you')}
      </span>
    )
  }

  return (
    <Avatar
      size={size}
      playerId={viewer.id}
      name={viewer.name}
      image={viewer.image}
      label={labelled ? viewer.name : undefined}
      covered={covered}
    />
  )
}

/**
 * One of the others' circles. The avatar draws at its 36px size and shrinks to 28px below the wide
 * breakpoint, so the size follows the card without a media query in script. Each circle sits under the
 * one after it, parted from it by a half see-through ring of the card's ground. The last circle of an open card folds on
 * hover, as the viewer's seat opens. A live arrival pops the avatar into its seat and throws the hero's
 * mint outline, which alone draws over the neighbours; the avatar stays under the next circle.
 */
function RailCircle({
  slot,
  first,
  folds,
  covered,
  arrivalOrder,
  size,
}: {
  readonly slot: RailSlot
  readonly first: boolean
  readonly folds: boolean
  /** The next circle covers this one's right edge, so its initials move clear of it. */
  readonly covered: boolean
  /** This seat's turn in a live arrival, or `null` when it is not arriving. */
  readonly arrivalOrder: number | null
  readonly size: SeatSize | undefined
}) {
  const arriving = arrivalOrder !== null
  const fillDelay = (arrivalOrder ?? 0) * ARRIVAL_STAGGER_MS

  return (
    <span
      data-rail-circle=""
      data-arriving={arriving ? '' : undefined}
      className={cn(
        'relative block shrink-0 rounded-full',
        size
          ? cn('shadow-[0_0_0_2px_var(--color-squad-cut)]', SEAT_SIZES[size])
          : 'size-7 shadow-[0_0_0_3px_var(--color-squad-cut)] lg:size-9',
        !first && '-ml-1.5',
        folds &&
          'transition-[width,margin-left,opacity,scale] [transition-duration:350ms,350ms,200ms,300ms] ease-out card-lit:ml-0 card-lit:w-0 card-lit:scale-40 card-lit:opacity-0'
      )}
    >
      <span className={avatarFit(size)}>
        {arriving ? (
          <span
            className="block motion-safe:animate-card-seat-fill"
            style={{ animationDelay: `${fillDelay}ms` } satisfies CSSProperties}
          >
            <RailAvatar slot={slot} covered={covered} size={size} />
          </span>
        ) : (
          <RailAvatar slot={slot} covered={covered} size={size} />
        )}
      </span>
      {arriving && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-0.75 z-10 rounded-full border-2 border-mint opacity-0 motion-safe:animate-card-seat-ping"
          style={{ animationDelay: `${fillDelay + ARRIVAL_PING_MS}ms` } satisfies CSSProperties}
        />
      )}
    </span>
  )
}

function RailAvatar({
  slot,
  covered,
  size = 36,
}: {
  readonly slot: RailSlot
  readonly covered: boolean
  readonly size: SeatSize | undefined
}) {
  switch (slot.kind) {
    case 'member':
      return (
        <Avatar
          size={size}
          playerId={slot.member.id}
          name={slot.member.name}
          image={slot.member.image}
          label={slot.member.name}
          covered={covered}
        />
      )
    case 'filled':
      return <span className="block size-full rounded-full bg-faint" />
    case 'vacant':
      return <Avatar size={size} state="vacant" />
  }
}
