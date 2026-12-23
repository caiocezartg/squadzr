'use client'

import { useSyncExternalStore } from 'react'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(REDUCED_MOTION_QUERY)
  query.addEventListener('change', onChange)
  return () => {
    query.removeEventListener('change', onChange)
  }
}

function getSnapshot(): boolean {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches
}

/**
 * The viewer's preference read straight from the browser. During hydration `useReducedMotion` still
 * returns the server snapshot, so an effect that must not run under reduced motion reads this too.
 */
export const prefersReducedMotion = getSnapshot

/** The server cannot know the preference, so the server HTML is the full-motion render. */
function getServerSnapshot(): boolean {
  return false
}

/**
 * Whether motion that starts by itself may run: never in the server HTML, where the preference is
 * unknown, and after hydration only for a viewer who did not ask for reduced motion.
 */
export function useAutoplayAllowed(): boolean {
  return useSyncExternalStore(subscribe, () => !getSnapshot(), getServerSnapshot)
}

/**
 * Whether the viewer asked for reduced motion, kept up to date when the preference changes. Scripted
 * animations read it to keep opacity and colour changes and drop movement, scale and loops
 * (docs/design/reference.md, Motion). CSS motion follows the media query in the global styles.
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
