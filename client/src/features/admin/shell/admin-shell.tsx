'use client'

import type { ReactNode } from 'react'
import { PlayerProfileLauncher } from '@/features/player-profile'
import { AdminSidebar } from './admin-sidebar'
import { AdminTopBar } from './admin-top-bar'

/**
 * Admin shell, apart from the app shell; stays mounted across sections. The profile launcher serves
 * "My profile" in the account menu.
 */
export function AdminShell({ children }: { readonly children: ReactNode }) {
  return (
    <PlayerProfileLauncher>
      <div className="bg-bg min-h-screen">
        <AdminSidebar />
        <div className="lg:pl-65">
          <AdminTopBar />
          <main className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-4.5 px-4 pt-6 pb-12 sm:px-6 lg:px-10 lg:pt-7.5 lg:pb-10">
            {children}
          </main>
        </div>
      </div>
    </PlayerProfileLauncher>
  )
}
