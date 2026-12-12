export type NotificationType = 'new-request' | 'stock-updated' | 'request-status-changed' | 'website-order-created'

export type NotificationResourceType = 'request' | 'website-order'

/** Persisted inbox record. Copy is generic; the route is derived from the signed-in role. */
export interface InboxNotification {
  id: string
  type: NotificationType
  message: string
  resourceType: NotificationResourceType | null
  resourceId: string | null
  createdAt: string
  read: boolean
}

export interface NotificationInbox {
  notifications: InboxNotification[]
  total: number
  unreadCount: number
}

export interface NotificationMutationResult {
  updated?: number
  dismissed?: number
  unreadCount: number
}
