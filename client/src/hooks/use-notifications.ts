import { useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { api } from '@/lib/api'
import { getUserFriendlyError } from '@/lib/error-messages'
import { notifyError } from '@/lib/notify'
import { setUnreadNotifications } from '@/lib/unread-notifications-store'
import {
  notificationChangeResponseSchema,
  notificationsResponseSchema,
  readAllNotificationsResponseSchema,
} from '@squadzr/schemas'
import type { UserNotification } from '@/types'

const EMPTY_NOTIFICATIONS: UserNotification[] = []

function playNotificationSound() {
  try {
    const ctx = new AudioContext()
    const tones = [880, 1100]

    tones.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.type = 'sine'
      osc.frequency.value = freq

      const start = ctx.currentTime + i * 0.15
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(0.25, start + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35)

      osc.start(start)
      osc.stop(start + 0.35)

      if (i === tones.length - 1) {
        osc.onended = () => ctx.close()
      }
    })
  } catch {
    // AudioContext may be unavailable or suspended in some environments
  }
}

/** Success refetches the notifications; failure toasts its message. */
function useNotificationMutation<TData, TVariables = void>(
  mutationFn: (variables: TVariables) => Promise<TData>
) {
  const queryClient = useQueryClient()
  const t = useTranslations()

  return useMutation({
    mutationFn,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['notifications'] })
    },
    onError: (err) => {
      notifyError(getUserFriendlyError(err, t))
    },
  })
}

interface UseNotificationsOptions {
  enabled: boolean
  limit?: number
}

export function useNotifications(options: UseNotificationsOptions) {
  const { enabled, limit = 20 } = options

  const query = useQuery({
    queryKey: ['notifications', { limit }],
    queryFn: () => api.get(`/api/notifications?limit=${limit}`, notificationsResponseSchema),
    enabled,
    refetchInterval: enabled ? 30_000 : false,
    staleTime: 15_000,
  })

  const markAsReadMutation = useNotificationMutation((notificationId: string) =>
    api.post(`/api/notifications/${notificationId}/read`, {}, notificationChangeResponseSchema)
  )

  const markAllAsReadMutation = useNotificationMutation(() =>
    api.post('/api/notifications/read-all', {}, readAllNotificationsResponseSchema)
  )

  const deleteNotificationMutation = useNotificationMutation((notificationId: string) =>
    api.delete(`/api/notifications/${notificationId}`, notificationChangeResponseSchema)
  )

  const notifications = query.data?.notifications ?? EMPTY_NOTIFICATIONS

  const newestSeenRef = useRef<number | null>(null)

  // Dates and not ids: dismissing a row lets an older one into the limited list, and that one is not news.
  useEffect(() => {
    if (!query.data) return

    const newest = Math.max(0, ...query.data.notifications.map((n) => Date.parse(n.createdAt)))
    const newestSeen = newestSeenRef.current
    if (newestSeen !== null && newest > newestSeen) playNotificationSound()

    newestSeenRef.current = Math.max(newestSeen ?? 0, newest)
  }, [query.data])

  const unreadCount = notifications.filter((n) => n.readAt === null).length

  // The document title shows the unread count, so the hook publishes it while it is mounted.
  useEffect(() => {
    setUnreadNotifications(unreadCount)
  }, [unreadCount])
  useEffect(() => () => setUnreadNotifications(0), [])

  return {
    notifications,
    unreadCount,
    markAsRead: markAsReadMutation.mutateAsync,
    isMarkingAsRead: markAsReadMutation.isPending,
    markAllAsRead: markAllAsReadMutation.mutateAsync,
    isMarkingAllAsRead: markAllAsReadMutation.isPending,
    deleteNotification: deleteNotificationMutation.mutateAsync,
    isDeletingNotification: deleteNotificationMutation.isPending,
  }
}
