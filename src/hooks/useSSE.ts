import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'

import { showRealtimeToast } from '@/components/notifications/RealtimeToast'
import { websiteOrdersKeys } from '@/hooks/useWebsiteOrders'
import { notificationsKeys } from '@/hooks/useNotifications'
import { notifyRequestEvent, notifyWebsiteOrderEvent, type RequestEventData, type WebsiteOrderEventData } from '@/lib/realtimeNotifications'
import type { UserRole } from '@/types/auth'

interface SseEnvelope<T> {
  data?: T
}

function parseEventData<T>(event: Event): T {
  try {
    const envelope = JSON.parse((event as MessageEvent<string>).data) as SseEnvelope<T>
    return envelope.data ?? ({} as T)
  } catch {
    return {} as T
  }
}

function invalidateProductCaches(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ['products'] })
  void queryClient.invalidateQueries({ queryKey: ['inventory-workbook'], refetchType: 'none' })
}

function invalidateRealtimeCaches(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: websiteOrdersKeys.all })
  void queryClient.invalidateQueries({ queryKey: ['requests'] })
  void queryClient.invalidateQueries({ queryKey: ['admin'] })
  void queryClient.invalidateQueries({ queryKey: ['projects'] })
  invalidateProductCaches(queryClient)
}

export function useSSE(enabled: boolean, userId?: string, role?: UserRole | null, suppressToasts = false) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  useEffect(() => {
    if (!enabled || !userId) return

    const base = (import.meta.env.VITE_API_BASE_URL ?? '/api/v1').replace(/\/$/, '')
    const source = new EventSource(`${base}/events`, { withCredentials: true })

    const handleRequestEvent = (event: Event, isNewRequest: boolean) => {
      const data = parseEventData<RequestEventData>(event)
      // A subscribed device gets the OS notification; do not also announce the same event
      // as a toast. Cache refreshes below still run, and failed subscriptions never set this.
      if (!suppressToasts) {
        notifyRequestEvent(
          data,
          isNewRequest,
          (message, action) => showRealtimeToast('request', message, action),
          role,
          navigate,
        )
      }
      invalidateRealtimeCaches(queryClient)
    }

    source.addEventListener('new-request', (event) => handleRequestEvent(event, true))
    source.addEventListener('request-status-changed', (event) => handleRequestEvent(event, false))
    source.addEventListener('website-order-updated', (event) => {
      const data = parseEventData<WebsiteOrderEventData>(event)
      void queryClient.invalidateQueries({ queryKey: websiteOrdersKeys.all })
      if (!suppressToasts) {
        notifyWebsiteOrderEvent(
          data,
          () => { void queryClient.invalidateQueries({ queryKey: websiteOrdersKeys.all }) },
          role,
          (message, action) => showRealtimeToast('order', message, action),
          navigate,
        )
      }
    })
    source.addEventListener('stock-updated', () => invalidateProductCaches(queryClient))
    // Emitted after any commit that added inbox records, and after this user's own read actions.
    source.addEventListener('notification-inbox-changed', () => {
      void queryClient.invalidateQueries({ queryKey: notificationsKeys.user(userId) })
    })
    source.onopen = () => invalidateRealtimeCaches(queryClient)

    // EventSource retries transient failures itself; closing here would disable that behavior.
    return () => source.close()
  }, [enabled, navigate, queryClient, role, suppressToasts, userId])
}
