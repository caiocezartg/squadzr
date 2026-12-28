import type { Ref } from 'react'
import { SpinnerIcon } from '@/components/icons/sign-icons'
import { cn } from '@/lib/utils'

interface SwitchProps {
  readonly checked: boolean
  /** The change is on its way: the switch keeps its position and ignores clicks. */
  readonly busy?: boolean
  /** No change is possible now. It stays focusable, so a keyboard user keeps their place. */
  readonly locked?: boolean
  readonly onToggle: () => void
  readonly 'aria-labelledby': string
  readonly 'aria-describedby'?: string
  readonly ref?: Ref<HTMLButtonElement>
}

/** An on/off setting that takes effect at once. The owner of the setting decides when it is on. */
export function Switch({
  checked,
  busy = false,
  locked = false,
  onToggle,
  ...button
}: SwitchProps) {
  const inert = busy || locked

  return (
    <button
      type="button"
      role="switch"
      {...button}
      aria-checked={checked}
      aria-busy={busy}
      aria-disabled={inert || undefined}
      onClick={inert ? undefined : onToggle}
      className={cn(
        // The pseudo-element widens the touch target to 44px.
        'focus-visible:outline-mint relative h-7 w-12 shrink-0 p-1 transition-colors duration-150 ease-out outline-none after:absolute after:-inset-2 focus-visible:outline-2 focus-visible:outline-offset-3 motion-reduce:transition-none',
        checked ? 'bg-mint' : 'bg-track',
        inert ? 'cursor-default' : 'cursor-pointer',
        locked && 'opacity-50'
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'grid size-5 place-items-center transition duration-150 ease-out motion-reduce:transition-none',
          checked ? 'bg-mint-ink text-mint translate-x-5' : 'bg-text-3 text-bg'
        )}
      >
        {busy && <SpinnerIcon className="size-3.5 motion-safe:animate-spin" />}
      </span>
    </button>
  )
}
