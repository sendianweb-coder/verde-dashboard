import { activityRequestRoute } from './projectHub/activity.ts'
import type { UserRole } from '../types/auth.ts'
import type { AppNotification } from '../types/notifications.ts'

export interface RequestEventData {
  requestId?: string
  status?: string
  action?: string
  notify?: boolean
  requester?: { name?: string }
}

export type PushNotification = (notification: AppNotification) => void
export interface NotificationToastAction {
  label: string
  onClick: () => void
}
export type ShowNotificationToast = (message: string, action?: NotificationToastAction) => void
export type NavigateTo = (path: string) => void

export function requestNotificationMessage(data: RequestEventData, isNewRequest: boolean) {
  const requestReference = data.requestId ?? 'request'
  if (isNewRequest) {
    const requester = data.requester?.name ? ` from ${data.requester.name}` : ''
    return `New request ${requestReference}${requester}.`
  }

  if (data.action === 'UPDATED') return `Request ${requestReference} was updated.`
  if (data.action === 'REAPPROVAL_REQUIRED') return `Request ${requestReference} was edited and needs re-approval.`
  if (data.action === 'RETURNED') return `Items were returned for request ${requestReference}.`
  if (data.action === 'ADJUSTED') return `Approved items were adjusted for request ${requestReference}.`
  if (data.status) return `Request ${requestReference} is now ${data.status.toLowerCase()}.`
  return `Request ${requestReference} was updated.`
}

export function notifyRequestEvent(
  data: RequestEventData,
  isNewRequest: boolean,
  pushNotification: PushNotification,
  showToast: ShowNotificationToast,
  role?: UserRole | null,
  navigate?: NavigateTo,
) {
  if (data.notify === false) return

  const link = data.requestId ? activityRequestRoute(role, data.requestId) : null
  const notification: AppNotification = {
    id: crypto.randomUUID(),
    type: isNewRequest ? 'new-request' : 'request-status-changed',
    message: requestNotificationMessage(data, isNewRequest),
    ...(link ? { link } : {}),
    createdAt: new Date().toISOString(),
    read: false,
  }

  pushNotification(notification)
  if (link && navigate) {
    showToast(notification.message, { label: 'View request', onClick: () => navigate(link) })
  } else {
    showToast(notification.message)
  }
}
