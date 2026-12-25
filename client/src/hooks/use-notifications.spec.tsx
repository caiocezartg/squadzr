/** The new-notification sound: it plays for a notification that arrives, and only for one. */

import { act, renderHook } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { squadReadyNotification } from '@/test/fixtures'
import { EnglishIntlProvider } from '@/test/intl'
import { createTestQueryClient } from '@/test/harness'
import type { NotificationsResponse, UserNotification } from '@/types'
import { useNotifications } from './use-notifications'

const LIMIT = 2

/** A notification created on that day of October. */
function notificationOf(day: number): UserNotification {
  return {
    ...squadReadyNotification,
    id: `11111111-1111-4111-8111-1111111111${day}`,
    createdAt: `2026-10-${day}T12:00:00.000Z`,
  }
}

const audioContext = vi.fn()

/** Mounts the hook over `initial` and returns how the server's next answer lands. */
function mountWith(initial: UserNotification[]) {
  const queryClient = createTestQueryClient()
  const answer = (notifications: UserNotification[]) =>
    queryClient.setQueryData<NotificationsResponse>(['notifications', { limit: LIMIT }], {
      notifications,
    })
  answer(initial)
  renderHook(() => useNotifications({ enabled: false, limit: LIMIT }), {
    wrapper: ({ children }: { readonly children: ReactNode }) => (
      <EnglishIntlProvider>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </EnglishIntlProvider>
    ),
  })
  return async (notifications: UserNotification[]) => {
    await act(async () => {
      answer(notifications)
      // The cache tells its observers on the next macrotask.
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

describe('the new-notification sound', () => {
  beforeEach(() => {
    audioContext.mockReset()
    vi.stubGlobal('AudioContext', audioContext)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('plays when a notification arrives, not for the ones already there', async () => {
    const receive = mountWith([notificationOf(12), notificationOf(11)])
    expect(audioContext).not.toHaveBeenCalled()

    await receive([notificationOf(13), notificationOf(12)])

    expect(audioContext).toHaveBeenCalledTimes(1)
  })

  it('plays for the first notification of an empty inbox', async () => {
    const receive = mountWith([])

    await receive([notificationOf(11)])

    expect(audioContext).toHaveBeenCalledTimes(1)
  })

  it('stays silent when a dismissal lets an older notification into the list', async () => {
    const receive = mountWith([notificationOf(13), notificationOf(12)])

    await receive([notificationOf(12), notificationOf(11)])

    expect(audioContext).not.toHaveBeenCalled()
  })
})
