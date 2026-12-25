import type { ReactNode } from 'react'

interface LobbyColumnsProps {
  readonly cover: ReactNode
  readonly children: ReactNode
}

/** The members column is capped at 40rem, so extra width goes to the cover. */
export function LobbyColumns({ cover, children }: LobbyColumnsProps) {
  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-stretch">
      {cover}
      <div className="flex min-w-0 flex-1 flex-col gap-5 xl:max-w-160 xl:flex-none xl:basis-[58%]">
        {children}
      </div>
    </div>
  )
}
