import { Button } from '@/components/ds/button'
import { cn } from '@/lib/utils'

interface RowProblemProps {
  readonly text: string
  readonly action: string
  /** The action is not possible yet; its label says when. */
  readonly waiting?: boolean
  readonly onAction: () => void
}

/** What went wrong with a setting, in one sentence, and the one thing to do about it. */
export function RowProblem({ text, action, waiting = false, onAction }: RowProblemProps) {
  return (
    <p className="text-amber text-sm/5.25">
      {text}{' '}
      <Button
        variant="link"
        aria-disabled={waiting || undefined}
        onClick={waiting ? undefined : onAction}
        // The margin takes the 44px touch target back out of the line's height.
        className={cn(
          '-mx-1 -my-3 px-1',
          waiting
            ? 'text-text-3 hover-fine:text-text-3 cursor-default tabular-nums'
            : 'text-text hover-fine:text-mint underline underline-offset-4'
        )}
      >
        {action}
      </Button>
    </p>
  )
}
