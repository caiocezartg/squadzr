import { Button } from '@/components/ds/button'
import { cn } from '@/lib/utils'

interface RowProblemProps {
  readonly role: 'status' | 'alert'
  readonly text: string | null
  /** The one thing to do about it. With none there is no problem to show, and the text is only announced. */
  readonly action: {
    readonly label: string
    /** The action is not possible yet; its label says when. */
    readonly waiting?: boolean
    readonly run: () => void
  } | null
}

/**
 * What went wrong with a setting, in one sentence, and its action. Only the sentence is announced: the
 * action's label may count seconds.
 */
export function RowProblem({ role, text, action }: RowProblemProps) {
  return (
    <p className={action ? 'text-amber col-span-full text-sm/5.25' : 'sr-only'}>
      <span role={role}>{text}</span>{' '}
      {action && (
        <Button
          variant="link"
          aria-disabled={action.waiting || undefined}
          onClick={action.waiting ? undefined : action.run}
          // The margin takes the 44px touch target back out of the line's height.
          className={cn(
            '-mx-1 -my-3 px-1',
            action.waiting
              ? 'text-text-3 hover-fine:text-text-3 cursor-default tabular-nums'
              : 'text-text hover-fine:text-mint underline underline-offset-4'
          )}
        >
          {action.label}
        </Button>
      )}
    </p>
  )
}
