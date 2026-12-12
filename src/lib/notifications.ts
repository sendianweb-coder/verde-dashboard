/**
 * Persisted-inbox presentation logic: role-safe routes and badge text.
 * Kept free of React so `src/lib/notifications.test.mjs` covers the real branches.
 */
import { activityRequestRoute } from './projectHub/activity.ts'
import type { UserRole } from '../types/auth.ts'
import type { InboxNotification } from '../types/notifications.ts'

/** Role-safe in-app route for a notification target, or null when the role has no such screen. */
export function notificationRoute(
  role: UserRole | null | undefined,
  notification: Pick<InboxNotification, 'resourceType' | 'resourceId'>,
): string | null {
  const resourceId = notification.resourceId
  if (!resourceId) return null

  if (notification.resourceType === 'request') return activityRequestRoute(role, resourceId)

  if (notification.resourceType === 'website-order') {
    if (role === 'STORE_KEEPER') return `/store-keeper/orders/${resourceId}`
    return role === 'ADMIN' || role === 'SUPER_ADMIN' ? `/admin/orders/${resourceId}` : null
  }

  return null
}

/** Badge text; never announces an unbounded number in a small pill. */
export function unreadBadgeLabel(unreadCount: number): string | null {
  if (!Number.isFinite(unreadCount) || unreadCount <= 0) return null
  return unreadCount > 99 ? '99+' : String(Math.trunc(unreadCount))
}
