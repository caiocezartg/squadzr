import type { ReactNode } from 'react'
import { Button } from './button'

interface EmptyStateProps {
  /** A decorative icon of 28px. */
  readonly icon: ReactNode
  readonly title: string
  readonly description: string
  readonly action?: {
    readonly label: string
    readonly onClick: () => void
  }
}

/** A list with nothing to show: what is missing, and the way out when there is one. */
export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="bg-card flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <span
        aria-hidden="true"
        className="bg-line text-muted flex size-13 [--icon-cut:var(--color-line)] items-center justify-center [&>svg]:size-7"
      >
        {icon}
      </span>
      <h2 className="type-panel-title-sm text-text">{title}</h2>
      <p className="type-body text-text-3 max-w-sm">{description}</p>
      {action && (
        <Button className="mt-2" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  )
}
