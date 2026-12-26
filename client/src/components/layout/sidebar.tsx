'use client'

import { GamesIcon, SquadsIcon } from '@/components/icons/squad-icons'
import { usePathname } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { OpenSquadCount } from '@/features/squad-board'
import { localizedPath } from '@/i18n/public-paths'
import { cn } from '@/lib/utils'
import { AppLink } from './app-link'
import { LanguageToggle } from './language-toggle'
import { NotificationsBell } from './notifications-bell'
import { SidebarActions } from './sidebar-actions'
import { SidebarLegal } from './sidebar-legal'
import { SidebarMySquads } from './sidebar-my-squads'
import { SidebarNavItem } from './sidebar-nav-item'
import { UserMenu } from './user-menu'

interface SidebarContentProps {
  /** Called when the viewer picks something that leaves the sidebar's place, so a drawer can close. */
  readonly onNavigate?: () => void
  /** The fixed column holds the bell beside the logo; the drawer leaves it to the top bar. */
  readonly withBell?: boolean
}

/** Rendered by both the fixed column and the drawer. */
export function SidebarContent({ onNavigate, withBell = false }: SidebarContentProps) {
  const t = useTranslations('ds.shell')
  const locale = useLocale()
  const pathname = usePathname()

  return (
    <div className="[--icon-cut:var(--color-menu)] flex h-full flex-col gap-6.5 px-4 pt-6 pb-5">
      <div className={cn('flex items-center justify-between gap-2', withBell && 'min-h-11')}>
        <AppLink
          href={localizedPath('/', locale)}
          aria-label={t('home')}
          onClick={onNavigate}
          className="block px-2"
        >
          <img src="/squadzr-logo.svg" alt="" className="block w-26" />
        </AppLink>
        {withBell && <NotificationsBell placement="sidebar" />}
      </div>

      <SidebarActions onNavigate={onNavigate} />

      <nav aria-label={t('navigation')} className="flex flex-col gap-0.5">
        <SidebarNavItem
          href="/squads"
          icon={SquadsIcon}
          current={pathname === '/squads'}
          onNavigate={onNavigate}
        >
          {t('allSquads')}
          <OpenSquadCount className="font-mono text-text-3 ml-auto text-[11px] font-bold" />
        </SidebarNavItem>
        <SidebarNavItem
          href="/games"
          icon={GamesIcon}
          current={pathname === '/games'}
          onNavigate={onNavigate}
        >
          {t('games')}
        </SidebarNavItem>
      </nav>

      <SidebarMySquads onNavigate={onNavigate} />

      {/* Without the viewer's squads, which take the room left, the controls still sit at the foot. */}
      <div className="mt-auto flex flex-col gap-2.5">
        <LanguageToggle />
        <UserMenu />
      </div>

      <SidebarLegal onNavigate={onNavigate} />
    </div>
  )
}

/** The sidebar of 1024px and up: a fixed 260px column. Below that the drawer takes its place. */
export function Sidebar() {
  const t = useTranslations('ds.shell')

  return (
    <aside
      aria-label={t('menu')}
      className="bg-menu fixed inset-y-0 left-0 z-30 hidden w-65 overflow-y-auto shadow-[inset_-1px_0_0_#16171b] lg:block"
    >
      <SidebarContent withBell />
    </aside>
  )
}
