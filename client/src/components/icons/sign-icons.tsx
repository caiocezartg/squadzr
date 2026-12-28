import type { ReactNode } from 'react'
import type { IconProps } from './squad-icons'

/** The frame of the simple signs: the Squad icons' stroke, square ends and corners, no movement. */
function Sign({ children, ...svg }: IconProps & { readonly children: ReactNode }) {
  return (
    <svg
      width={24}
      height={24}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      {...svg}
    >
      {children}
    </svg>
  )
}

function pathSign(name: string, d: string) {
  function PathSign(props: IconProps) {
    return (
      <Sign data-sign={name} {...props}>
        <path d={d} />
      </Sign>
    )
  }
  return PathSign
}

export const CloseIcon = pathSign('close', 'M6 6l12 12M18 6L6 18')
export const PlusIcon = pathSign('plus', 'M12 5v14M5 12h14')
export const MinusIcon = pathSign('minus', 'M5 12h14')
export const CheckIcon = pathSign('check', 'M5 12.5l4.5 4.5L19 7')
export const DoubleCheckIcon = pathSign('double-check', 'M2.5 12.5L7 17l9-10M12.5 16l1 1 8.5-10')
export const SearchIcon = pathSign(
  'search',
  'M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM16 16l5 5'
)
export const MenuIcon = pathSign('menu', 'M4 6h16M4 12h16M4 18h16')
export const ArrowLeftIcon = pathSign('arrow-left', 'M20 12H5M11 5.5L4.5 12l6.5 6.5')
export const ArrowRightIcon = pathSign('arrow-right', 'M4 12h15M13 5.5l6.5 6.5-6.5 6.5')
export const ArrowDownIcon = pathSign('arrow-down', 'M12 4v15M5.5 13l6.5 6.5 6.5-6.5')
export const ChevronLeftIcon = pathSign('chevron-left', 'M14.5 6l-6 6 6 6')
export const ChevronRightIcon = pathSign('chevron-right', 'M9.5 6l6 6-6 6')
export const ExternalLinkIcon = pathSign('external-link', 'M14 4h6v6M19.5 4.5L11 13M9 5H4v15h15v-5')
export const RetryIcon = pathSign('retry', 'M19.5 13a7.5 7.5 0 1 1-2-6l2.5 2.5M20 4v5.5h-5.5')
export const SpinnerIcon = pathSign('spinner', 'M20.5 12A8.5 8.5 0 1 1 12 3.5')
export const SendIcon = pathSign('send', 'M4 4l17 8-17 8 2.5-8zM6.5 12H13')
export const WarningIcon = pathSign('warning', 'M12 4l9 16H3zM12 10v4M12 17v.01')
export const DoorIcon = pathSign('door', 'M6 21V3h12v18M3 21h18M14 12v.01')
export const ShieldCheckIcon = pathSign(
  'shield-check',
  'M12 3l8 3v6c0 4.5-3 7.5-8 9.5C7 19.5 4 16.5 4 12V6zM8.5 12l2.5 2.5 4.5-5'
)
export const ShieldAlertIcon = pathSign(
  'shield-alert',
  'M12 3l8 3v6c0 4.5-3 7.5-8 9.5C7 19.5 4 16.5 4 12V6zM12 8v4M12 15.5v.01'
)
export const SettingsIcon = pathSign(
  'settings',
  'M12 2.500l8.200 4.750v9.500L12 21.500l-8.200-4.750v-9.500zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0z'
)
export const PhoneIcon = pathSign('phone', 'M6.5 3h11v18h-11zM11.5 17.5h1')
export const SpeakerIcon = pathSign(
  'speaker',
  'M3.5 9h4L12 5v14l-4.5-4h-4zM15.5 9a4.2 4.2 0 0 1 0 6M18.5 6a8.5 8.5 0 0 1 0 12'
)
export const PlayIcon = pathSign('play', 'M7 4.5L19 12 7 19.5z')
export const NoPlayerIcon = pathSign(
  'no-player',
  'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2.5 21v-1a6.5 6 0 0 1 13 0v1M17 8l4 4M21 8l-4 4'
)

function roundSign(name: string, d: string) {
  function RoundSign(props: IconProps) {
    return (
      <Sign data-sign={name} {...props}>
        <circle cx={12} cy={12} r={9} />
        <path d={d} />
      </Sign>
    )
  }
  return RoundSign
}

export const ClockIcon = roundSign('clock', 'M12 7v5l3 2')
export const GlobeIcon = roundSign(
  'globe',
  'M3.5 12h17M12 3c-5 5.5-5 12.5 0 18M12 3c5 5.5 5 12.5 0 18'
)
export const InfoIcon = roundSign('info', 'M12 11.5V16M12 8v.01')
export const HelpIcon = roundSign(
  'help',
  'M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.5M12 16.5v.01'
)
export const CloseCircleIcon = roundSign('close-circle', 'M9 9l6 6M15 9l-6 6')
