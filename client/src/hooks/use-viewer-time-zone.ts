import { useSyncExternalStore } from 'react'

const subscribeToNothing = () => () => {}
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone
/** The server cannot know the viewer's zone, and hydration has to start from what it rendered. */
const serverTimeZone = () => 'UTC'

/** The viewer's own zone. next-intl reports a date formatted without one, so it is passed explicitly. */
export function useViewerTimeZone(): string {
  return useSyncExternalStore(subscribeToNothing, browserTimeZone, serverTimeZone)
}
