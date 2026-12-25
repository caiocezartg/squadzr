'use client'

import { useEffect, useSyncExternalStore } from 'react'
import {
  getServerUnreadNotifications,
  getUnreadNotifications,
  subscribeToUnreadNotifications,
} from '@/lib/unread-notifications-store'

/** The count prefix this component writes, so a new count replaces it instead of stacking. */
const COUNT_PREFIX = /^\(\d+\) /

/**
 * Puts the unread count in front of the route's title. Next's metadata can write the title after
 * this commit, so the head is watched and the count added again.
 */
export function DocumentTitle() {
  const unread = useSyncExternalStore(
    subscribeToUnreadNotifications,
    getUnreadNotifications,
    getServerUnreadNotifications
  )

  useEffect(() => {
    const withCount = () => {
      const title = document.title.replace(COUNT_PREFIX, '')
      const next = unread > 0 ? `(${unread}) ${title}` : title
      if (document.title !== next) document.title = next
    }

    withCount()
    const observer = new MutationObserver(withCount)
    observer.observe(document.head, { childList: true, subtree: true, characterData: true })
    return () => observer.disconnect()
  }, [unread])

  return null
}
