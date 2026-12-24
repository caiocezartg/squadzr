'use client'

import { AppLink } from './app-link'
import { MobileDrawer } from './mobile-drawer'
import { NotificationsBell } from './notifications-bell'
import { SidebarContent } from './sidebar'
import { useLocale, useTranslations } from 'next-intl'
import { localizedPath } from '@/i18n/public-paths'

/**
 * The bar below 1024px: the logo, which links to the landing in the current language, the bell and
 * the button that opens the sidebar as a drawer. It is the only place of the bell at these widths, so
 * the drawer has none.
 */
export function TopBar() {
  const t = useTranslations('ds.shell')
  const locale = useLocale()

  return (
    <header className="bg-menu sticky top-0 z-30 flex h-14 items-center justify-between pr-2 pl-4 shadow-[inset_0_-1px_0_#16171b] lg:hidden">
      <AppLink href={localizedPath('/', locale)} aria-label={t('home')} className="block">
        <img src="/squadzr-logo.svg" alt="" className="block w-24" />
      </AppLink>
      <div className="flex items-center gap-1">
        <NotificationsBell placement="top-bar" />
        <MobileDrawer>{(close) => <SidebarContent onNavigate={close} />}</MobileDrawer>
      </div>
    </header>
  )
}
