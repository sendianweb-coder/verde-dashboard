import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  clearNotifications,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/api/notifications.api'
import { useAuthStore } from '@/store/authStore'
import type { NotificationInbox } from '@/types/notifications'

export const NOTIFICATION_PAGE_SIZE = 20

/** Keyed per authenticated user so an account switch can never surface another user's inbox. */
export const notificationsKeys = {
  all: ['notifications'] as const,
  user: (userId: string | undefined) => ['notifications', userId ?? 'anonymous'] as const,
}

export function useNotifications(userId: string | undefined) {
  return useQuery({
    queryKey: notificationsKeys.user(userId),
    queryFn: async (): Promise<NotificationInbox> => {
      const page = await getNotifications({ offset: 0, limit: NOTIFICATION_PAGE_SIZE })
      return { notifications: page.data, total: page.pagination.total, unreadCount: page.unreadCount }
    },
    enabled: Boolean(userId),
    staleTime: 30_000,
    // Read state is shared between sessions through SSE; polling and focus refresh cover a lost stream.
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  })
}

const useInvalidateInbox = () => {
  const queryClient = useQueryClient()
  const userId = useAuthStore((state) => state.user?.id)
  return () => {
    void queryClient.invalidateQueries({ queryKey: notificationsKeys.user(userId) })
  }
}

export function useMarkNotificationRead() {
  const invalidateInbox = useInvalidateInbox()
  return useMutation({
    mutationFn: (id: string) => markNotificationRead(id),
    onSettled: invalidateInbox,
  })
}

export function useMarkAllNotificationsRead() {
  const invalidateInbox = useInvalidateInbox()
  return useMutation({
    mutationFn: () => markAllNotificationsRead(),
    onSettled: invalidateInbox,
  })
}

export function useClearNotifications() {
  const invalidateInbox = useInvalidateInbox()
  return useMutation({
    mutationFn: () => clearNotifications(),
    onSettled: invalidateInbox,
  })
}
