'use client'

import type { LucideIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ds/button'
import { LoadError } from '@/components/ds/load-error'
import { cn } from '@/lib/utils'

const SKELETON_ROWS = 8

interface ListSkeletonProps {
  readonly label: string
  /** The row's height, when the list's rows are not the usual one-line ones. */
  readonly rowClassName?: string
}

/** A list's loading state, only for a page nobody read before: the rows' places, as bars. */
export function ListSkeleton({ label, rowClassName = 'h-11' }: ListSkeletonProps) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-2">
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <div key={index} aria-hidden="true" className={cn('bg-card animate-pulse', rowClassName)} />
      ))}
    </div>
  )
}

interface ListEmptyProps {
  readonly icon: LucideIcon
  readonly title: string
  readonly description?: string
  readonly action?: { readonly label: string; readonly onClick: () => void }
}

/** Nothing to show: the list is empty, nothing matches, or the page lies past the end. */
export function ListEmpty({ icon: Icon, title, description, action }: ListEmptyProps) {
  return (
    <div className="bg-panel flex flex-col items-center gap-3 px-6 py-14 text-center shadow-[inset_0_0_0_1px_var(--color-line)]">
      <span className="bg-line text-muted flex size-13 items-center justify-center">
        <Icon aria-hidden="true" className="size-5.5" strokeWidth={2.2} />
      </span>
      <h2 className="type-panel-title-sm text-text break-words">{title}</h2>
      {description && <p className="type-body text-text-3 max-w-sm">{description}</p>}
      {action && (
        <Button variant="secondary" className="mt-1" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  )
}

interface AdminLoadErrorProps {
  readonly message: string
  readonly onRetry: () => void
}

export function AdminLoadError({ message, onRetry }: AdminLoadErrorProps) {
  const t = useTranslations('admin')

  return <LoadError message={message} retryLabel={t('retry')} onRetry={onRetry} />
}
