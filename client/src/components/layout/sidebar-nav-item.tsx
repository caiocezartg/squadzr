import type { ComponentType, ReactNode, SVGProps } from 'react'
import { cn } from '@/lib/utils'
import { AppLink } from './app-link'

interface SidebarNavItemProps {
  readonly href: string
  readonly icon: ComponentType<SVGProps<SVGSVGElement>>
  /** Whether the viewer is on the item's page. */
  readonly current: boolean
  readonly onNavigate: (() => void) | undefined
  readonly children: ReactNode
}

/** A page of the app. The current one has no transition: it takes its ground and edge the moment the page does. */
export function SidebarNavItem({
  href,
  icon: Icon,
  current,
  onNavigate,
  children,
}: SidebarNavItemProps) {
  return (
    <AppLink
      href={href}
      onClick={onNavigate}
      aria-current={current ? 'page' : undefined}
      className={cn(
        '[--icon-accent:var(--color-mint)] type-ui focus-visible:outline-mint flex min-h-11 items-center gap-3 p-3 text-sm focus-visible:outline-2 focus-visible:-outline-offset-2',
        current
          ? 'bg-raised [--icon-cut:var(--color-raised)] text-text shadow-[inset_2px_0_0_var(--color-mint)]'
          : 'text-text-3 hover-fine:bg-card hover-fine:[--icon-cut:var(--color-card)] hover-fine:text-text'
      )}
    >
      <Icon aria-hidden className="size-5.75 shrink-0" />
      {children}
    </AppLink>
  )
}
