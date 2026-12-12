import { activityRequestRoute } from './projectHub/activity.ts'
import { hasAdminPowers } from './roles.ts'
import type { UserRole } from '../types/auth.ts'

export interface RequestEventData {
  requestId?: string
  status?: string
  action?: string
  notify?: boolean
  requester?: { name?: string }
}

export interface WebsiteOrderEventData {
  orderId?: number
  orderNumber?: string
  isNew?: boolean
}

export interface NotificationToastAction {
  label: string
  onClick: () => void
}
export type ShowNotificationToast = (message: string, action?: NotificationToastAction) => void
export type NavigateTo = (path: string) => void

export function notifyWebsiteOrderEvent(
  data: WebsiteOrderEventData,
  invalidateOrders: () => void,
  role: UserRole | null | undefined,
  showToast: ShowNotificationToast,
  navigate: NavigateTo,
) {
  invalidateOrders()
  if (data.isNew !== true || (!hasAdminPowers(role) && role !== 'STORE_KEEPER')) return

  const orderNumber = data.orderNumber ?? (data.orderId ? String(data.orderId) : undefined)
  const message = orderNumber ? `New website order #${orderNumber}.` : 'A new website order arrived.'
  const ordersPath = role === 'STORE_KEEPER' ? '/store-keeper/orders' : '/admin/orders'
  const hasOrderId = Number.isSafeInteger(data.orderId) && (data.orderId ?? 0) > 0
  const link = hasOrderId ? `${ordersPath}/${data.orderId}` : ordersPath
  showToast(message, { label: hasOrderId ? 'View order' : 'View orders', onClick: () => navigate(link) })
}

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
  showToast: ShowNotificationToast,
  role?: UserRole | null,
  navigate?: NavigateTo,
) {
  if (data.notify === false) return

  const link = data.requestId ? activityRequestRoute(role, data.requestId) : null
  const message = requestNotificationMessage(data, isNewRequest)

  // The list itself comes from the persisted inbox; this only announces the event.
  if (link && navigate) {
    showToast(message, { label: 'View request', onClick: () => navigate(link) })
  } else {
    showToast(message)
  }
}
