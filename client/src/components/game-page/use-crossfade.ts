import { useState } from 'react'

/** The image shown now, and the one it took over from, which stays under it as it fades in. */
interface Crossfade {
  readonly current: string
  readonly previous: string | null
}

/** Remembers the image that `current` replaced. There is none until the first change. */
export function useCrossfade(current: string): Crossfade {
  const [fade, setFade] = useState<Crossfade>({ current, previous: null })
  if (fade.current === current) return fade

  const next = { current, previous: fade.current }
  setFade(next)
  return next
}
