import { WarningIcon } from '@/components/icons/sign-icons'
import { Button } from './button'

interface LoadErrorProps {
  readonly message: string
  readonly retryLabel: string
  readonly onRetry: () => void
}

/** A read that failed with nothing to show in its place: what happened, and the way to try again. */
export function LoadError({ message, retryLabel, onRetry }: LoadErrorProps) {
  return (
    <div className="flex flex-col items-start gap-3">
      <div
        role="alert"
        className="bg-danger-ground text-danger flex w-full items-center gap-3 px-4 py-3.5 text-sm font-semibold"
      >
        <WarningIcon aria-hidden="true" className="size-4.5 shrink-0" strokeWidth={2.4} />
        {message}
      </div>
      <Button variant="secondary" onClick={onRetry}>
        {retryLabel}
      </Button>
    </div>
  )
}
