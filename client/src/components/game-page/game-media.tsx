'use client'

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import type { GameScreenshotDto } from '@squadzr/schemas'

/** One image of the game: large for the player, small for its thumbnail and the glow. */
export type GameImage = GameScreenshotDto

interface GameMedia {
  readonly images: readonly GameImage[]
  readonly coverUrl: string
  /** The index of the image the player shows. */
  readonly selected: number
  readonly select: (index: number) => void
}

const GameMediaContext = createContext<GameMedia | undefined>(undefined)

/** Holds which of the game's images is current, for the player that shows it and the glow it lights. */
export function GameMediaProvider({
  images,
  coverUrl,
  children,
}: {
  readonly images: readonly GameImage[]
  readonly coverUrl: string
  readonly children: ReactNode
}) {
  const [selected, select] = useState(0)
  const media = useMemo(
    () => ({ images, coverUrl, selected, select }),
    [images, coverUrl, selected]
  )

  return <GameMediaContext value={media}>{children}</GameMediaContext>
}

export function useGameMedia(): GameMedia {
  const media = useContext(GameMediaContext)
  if (!media) throw new Error('useGameMedia needs a GameMediaProvider above it')
  return media
}
