import { apiClient } from '@/api/client'
import type { ApiSuccessResponse, OffsetPaginationMeta } from '@/types/common'
import type { InboxNotification, NotificationMutationResult } from '@/types/notifications'

export interface NotificationListResponse {
  success: boolean
  data: InboxNotification[]
  pagination: OffsetPaginationMeta
  unreadCount: number
}

export async function getNotifications(params: { offset: number; limit: number }): Promise<NotificationListResponse> {
  const { data } = await apiClient.get<NotificationListResponse>('/notifications', { params })
  return data
}

export async function markNotificationRead(id: string): Promise<InboxNotification> {
  const { data } = await apiClient.patch<ApiSuccessResponse<InboxNotification>>(`/notifications/${id}/read`)
  return data.data
}

export async function markAllNotificationsRead(): Promise<NotificationMutationResult> {
  const { data } = await apiClient.post<ApiSuccessResponse<NotificationMutationResult>>('/notifications/read-all')
  return data.data
}

export async function clearNotifications(): Promise<NotificationMutationResult> {
  const { data } = await apiClient.post<ApiSuccessResponse<NotificationMutationResult>>('/notifications/clear')
  return data.data
}
