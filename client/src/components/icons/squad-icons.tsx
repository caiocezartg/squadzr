import type { ReactNode, SVGProps } from 'react'
import { cn } from '@/lib/utils'

export type IconProps = Omit<SVGProps<SVGSVGElement>, 'children' | 'name'>

/** The icons that move. The name selects the icon's movement in `src/styles/icons.css`. */
export type SquadIconName =
  | 'squads'
  | 'games'
  | 'create'
  | 'enter'
  | 'leave'
  | 'search'
  | 'filter'
  | 'bell'
  | 'users'
  | 'crown'
  | 'lock'
  | 'copy'
  | 'chat'
  | 'ready'
  | 'link'
  | 'profile'

/**
 * The frame of the 16 Squad icons: a filled circle is a player, and the circle with a plus is an open
 * seat. The icon draws in the text colour. Two custom properties, inherited from the control around
 * it, set the rest: `--icon-cut`, the ground's colour, parts overlapping avatars and draws the eyes;
 * `--icon-accent` colours the part that acts.
 *
 * An icon has no movement of its own: the control that holds it starts it (see `IconMotion`).
 */
function SquadIcon({
  name,
  className,
  children,
  ...svg
}: IconProps & { readonly name: SquadIconName; readonly children: ReactNode }) {
  return (
    <svg
      width={24}
      height={24}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      aria-hidden="true"
      {...svg}
      data-squad-icon={name}
      className={cn('squad-icon', className)}
    >
      {children}
    </svg>
  )
}

interface CircleProps {
  readonly x: number
  readonly y: number
  readonly r: number
  /** The names the movement of this part goes by in the stylesheet. */
  readonly part?: string
}

function Eyes({ x, y, r }: CircleProps) {
  const cy = y - r * 0.08

  return (
    <>
      <circle className="squad-icon-cut-fill" cx={x - r * 0.36} cy={cy} r={r * 0.22} />
      <circle className="squad-icon-cut-fill" cx={x + r * 0.36} cy={cy} r={r * 0.22} />
    </>
  )
}

/** A player: a filled circle, parted from what it covers by a ring of the ground's colour. */
function Player({
  faceless = false,
  part,
  ...circle
}: CircleProps & { readonly faceless?: boolean }) {
  return (
    <g className={cn('squad-icon-part', part)}>
      <circle className="squad-icon-player" cx={circle.x} cy={circle.y} r={circle.r} />
      {!faceless && <Eyes {...circle} />}
    </g>
  )
}

function Dot({ x, y, r, part }: CircleProps) {
  return <circle className={cn('squad-icon-solid squad-icon-part', part)} cx={x} cy={y} r={r} />
}

export function SquadsIcon(props: IconProps) {
  return (
    <SquadIcon name="squads" {...props}>
      <Player x={5.9} y={6.8} r={6} part="part-a" />
      <Player x={18.1} y={6.8} r={6} part="part-b" />
      <Player x={12} y={17} r={6.6} part="part-c" />
    </SquadIcon>
  )
}

export function GamesIcon(props: IconProps) {
  return (
    <SquadIcon name="games" {...props}>
      <g className="squad-icon-part part-pad">
        <path
          className="squad-icon-solid"
          d="M6.5 4.500h11c2.7 0 4 1.6 4.5 4l1.7 8c.6 2.7-1 4.5-3.1 4.5-1.6 0-2.7-1-3.7-2.600L15.7 16.500H8.300l-1.2 1.900C6.1 20 5 21 3.4 21c-2.1 0-3.7-1.8-3.1-4.500l1.7-8c.5-2.4 1.8-4 4.5-4z"
        />
        <path
          className="squad-icon-cut-line"
          strokeWidth={2.3}
          d="M7.5 7.800v5.600M4.7 10.600h5.6"
        />
        <circle
          className="squad-icon-cut-fill squad-icon-part part-a"
          cx={16.7}
          cy={10.6}
          r={2.5}
        />
      </g>
    </SquadIcon>
  )
}

/** On hover two players come out from behind the seat, drawn past the left edge of the icon's box. */
export function CreateIcon(props: IconProps) {
  return (
    <SquadIcon name="create" {...props}>
      <Player x={6.6} y={12} r={6.2} part="part-z" />
      <Player x={6.6} y={12} r={6.2} part="part-a" />
      <g className="squad-icon-part part-seat">
        <circle
          className="squad-icon-cut-line squad-icon-ground"
          strokeWidth={5}
          cx={15}
          cy={12}
          r={7.2}
        />
        <circle className="squad-icon-ground part-ring" cx={15} cy={12} r={7} />
        <path className="squad-icon-part part-plus" d="M15 8.300v7.400M11.3 12h7.4" />
        <g className="squad-icon-part part-face">
          <Eyes x={15} y={12} r={7} />
        </g>
      </g>
    </SquadIcon>
  )
}

export function EnterIcon(props: IconProps) {
  return (
    <SquadIcon name="enter" {...props}>
      <path d="M12.5 3h9v18h-9" />
      <Player x={7} y={12} r={6} part="part-a squad-icon-accent" />
    </SquadIcon>
  )
}

export function LeaveIcon(props: IconProps) {
  return (
    <SquadIcon name="leave" {...props}>
      <path d="M11.5 3h-9v18h9" />
      <Player x={14.5} y={12} r={6} part="part-a" />
    </SquadIcon>
  )
}

export function SearchIcon(props: IconProps) {
  return (
    <SquadIcon name="search" {...props}>
      <g className="squad-icon-part part-lens">
        <circle cx={10.2} cy={10.2} r={7.7} />
        <path d="M15.8 15.800l6 6" />
        <g className="squad-icon-part part-a squad-icon-accent">
          <circle className="squad-icon-solid" cx={10.2} cy={8.6} r={2.5} />
          <path className="squad-icon-solid" d="M5.7 15.200a4.6 4 0 0 1 9 0a6.5 6.5 0 0 1-9 0z" />
        </g>
      </g>
    </SquadIcon>
  )
}

export function FilterIcon(props: IconProps) {
  return (
    <SquadIcon name="filter" {...props}>
      <path opacity={0.55} d="M2 7h20M2 17h20" />
      <Player faceless x={15.5} y={7} r={3.7} part="part-a squad-icon-accent" />
      <Player faceless x={8.5} y={17} r={3.7} part="part-b squad-icon-accent" />
    </SquadIcon>
  )
}

export function BellIcon(props: IconProps) {
  return (
    <SquadIcon name="bell" {...props}>
      <path
        className="squad-icon-part part-bell"
        d="M5.5 16.500V10a6.5 6.5 0 0 1 13 0v6.500M2.8 16.700h18.4"
      />
      <Dot x={12} y={20.6} r={2.2} part="part-a squad-icon-accent" />
    </SquadIcon>
  )
}

export function UsersIcon(props: IconProps) {
  return (
    <SquadIcon name="users" {...props}>
      <Player x={4.9} y={12} r={4.3} part="part-a part-behind" />
      <Player x={19.1} y={12} r={4.3} part="part-b part-behind" />
      <Player x={12} y={12} r={6} part="part-c" />
    </SquadIcon>
  )
}

export function CrownIcon(props: IconProps) {
  return (
    <SquadIcon name="crown" {...props}>
      <path d="M4.5 19.500h15l1.5-9-4.7 3.200L12 7l-4.3 6.700L3 10.500z" />
      <Dot x={2.8} y={8.5} r={1.9} part="part-a" />
      <Dot x={12} y={4.3} r={1.9} part="part-b" />
      <Dot x={21.2} y={8.5} r={1.9} part="part-c" />
    </SquadIcon>
  )
}

export function LockIcon(props: IconProps) {
  return (
    <SquadIcon name="lock" {...props}>
      <path className="squad-icon-part part-shackle" d="M7.5 11V7.500a4.5 4.5 0 0 1 9 0V11" />
      <path d="M4.5 11h15v10h-15z" />
      <Dot x={12} y={16} r={2.2} part="part-a squad-icon-accent" />
    </SquadIcon>
  )
}

/** `copied` shows the check in the player's place. It follows the copy's result, not the click. */
export function CopyIcon({ copied = false, ...props }: IconProps & { readonly copied?: boolean }) {
  return (
    <SquadIcon name="copy" {...props}>
      <path opacity={0.55} d="M7 3.500h13.500V17" />
      <g className="squad-icon-part part-a">
        <path d="M3.5 7.500h13v13h-13z" />
        {copied ? (
          <path data-mark="check" d="M6.7 14l2.5 2.5 4.4-5" />
        ) : (
          <circle className="squad-icon-solid" cx={10} cy={14} r={2.9} />
        )}
      </g>
    </SquadIcon>
  )
}

export function ChatIcon(props: IconProps) {
  return (
    <SquadIcon name="chat" {...props}>
      <path d="M2.5 4h19v13H11l-5 4v-4H2.500z" />
      <Dot x={7.3} y={10.5} r={1.7} part="part-a squad-icon-accent" />
      <Dot x={12} y={10.5} r={1.7} part="part-b squad-icon-accent" />
      <Dot x={16.7} y={10.5} r={1.7} part="part-c squad-icon-accent" />
    </SquadIcon>
  )
}

export function ReadyIcon(props: IconProps) {
  return (
    <SquadIcon name="ready" {...props}>
      <Dot x={12} y={12} r={10} part="part-a squad-icon-accent" />
      <path
        className="squad-icon-cut-line part-check"
        strokeWidth={2.8}
        pathLength={1}
        d="M7 12.300l3.6 3.5 6.6-7.3"
      />
    </SquadIcon>
  )
}

export function LinkIcon(props: IconProps) {
  return (
    <SquadIcon name="link" {...props}>
      <path d="M8 16l8-8" />
      <Dot x={6} y={18} r={4} part="part-a" />
      <circle className="squad-icon-ground squad-icon-part part-b" cx={18} cy={6} r={3.4} />
    </SquadIcon>
  )
}

export function ProfileIcon(props: IconProps) {
  return (
    <SquadIcon name="profile" {...props}>
      <g className="squad-icon-part part-a">
        <circle className="squad-icon-solid" cx={12} cy={7.5} r={5} />
        <Eyes x={12} y={7.5} r={5} />
      </g>
      <path className="squad-icon-solid" d="M2.5 22a9.5 7.5 0 0 1 19 0z" />
    </SquadIcon>
  )
}
