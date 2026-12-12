import { ClipboardList, ShoppingBag } from 'lucide-react'
import { createElement, type ReactElement } from 'react'
import { toast } from 'sonner'

import { realtimeToastOptions } from '@/lib/notificationUi'
import type { NotificationToastAction } from '@/lib/realtimeNotifications'

import './RealtimeToast.css'

export type RealtimeToastKind = 'order' | 'request'

const icons: Record<RealtimeToastKind, ReactElement> = {
  order: createElement(ShoppingBag, { size: 16, 'aria-hidden': true }),
  request: createElement(ClipboardList, { size: 16, 'aria-hidden': true }),
}

/** Realtime event toast: one compact card with an explicit way to reach the record. */
export function showRealtimeToast(kind: RealtimeToastKind, message: string, action?: NotificationToastAction) {
  toast(message, { ...realtimeToastOptions(action), icon: icons[kind] })
}
