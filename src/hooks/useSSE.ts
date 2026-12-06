import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { notifyRequestEvent, type RequestEventData } from '@/lib/realtimeNotifications'
import { useNotificationStore } from '@/store/notificationStore'
import type { UserRole } from '@/types/auth'

interface SseEnvelope {
  data?: RequestEventData
}

function parseEventData(event: Event): RequestEventData {
  try {
    const envelope = JSON.parse((event as MessageEvent<string>).data) as SseEnvelope
    return envelope.data ?? {}
  } catch {
    return {}
  }
}

function invalidateProductCaches(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ['products'] })
  void queryClient.invalidateQueries({ queryKey: ['inventory-workbook'], refetchType: 'none' })
}

function invalidateRealtimeCaches(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ['requests'] })
  void queryClient.invalidateQueries({ queryKey: ['admin'] })
  void queryClient.invalidateQueries({ queryKey: ['projects'] })
  invalidateProductCaches(queryClient)
}

export function useSSE(enabled: boolean, userId?: string, role?: UserRole | null) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const pushNotification = useNotificationStore((state) => state.pushNotification)

  useEffect(() => {
    if (!enabled || !userId) return

    const base = (import.meta.env.VITE_API_BASE_URL ?? '/api/v1').replace(/\/$/, '')
    const source = new EventSource(`${base}/events`, { withCredentials: true })

    const handleRequestEvent = (event: Event, isNewRequest: boolean) => {
      const data = parseEventData(event)
      notifyRequestEvent(
        data,
        isNewRequest,
        pushNotification,
        (message, action) => toast(message, action ? { action } : undefined),
        role,
        navigate,
      )
      invalidateRealtimeCaches(queryClient)
    }

    source.addEventListener('new-request', (event) => handleRequestEvent(event, true))
    source.addEventListener('request-status-changed', (event) => handleRequestEvent(event, false))
    source.addEventListener('stock-updated', () => invalidateProductCaches(queryClient))
    source.onopen = () => invalidateRealtimeCaches(queryClient)

    // EventSource retries transient failures itself; closing here would disable that behavior.
    return () => source.close()
  }, [enabled, navigate, pushNotification, queryClient, role, userId])
}
