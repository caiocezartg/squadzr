'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'
import { useGameMedia } from './game-media'

/** The image lighting the page, and the one it took over from, which stays under it as it fades in. */
interface Light {
  readonly current: string
  readonly previous: string | null
}

const IMAGE_CLASSES =
  'absolute -inset-x-[10%] -top-[10%] h-[95%] w-[120%] max-w-none object-cover blur-[90px] brightness-80 saturate-[1.7]'

/**
 * The game's colour behind the page: the current image (the cover without one), blurred, which changes
 * with the player's. It stays in view while the page scrolls and ends with it, above the footer. The
 * grey layer over it only darkens what is brighter than itself, so a white screenshot never costs the
 * text on it its 4.5:1 contrast, and any darker one keeps its own colours.
 */
export function GameGlow() {
  const { images, coverUrl, selected } = useGameMedia()
  const image = images[selected]?.thumbUrl ?? coverUrl
  const [light, setLight] = useState<Light>({ current: image, previous: null })
  if (light.current !== image) setLight({ current: image, previous: light.current })

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-1 overflow-clip">
      <div className="bg-bg sticky top-0 isolate h-svh overflow-hidden opacity-50">
        {light.previous && <img src={light.previous} alt="" className={IMAGE_CLASSES} />}
        <img
          key={light.current}
          src={light.current}
          alt=""
          className={cn(IMAGE_CLASSES, light.previous && 'motion-safe:animate-glow-in')}
        />
        <div className="absolute inset-0 bg-[#969696] mix-blend-darken" />
      </div>
    </div>
  )
}
