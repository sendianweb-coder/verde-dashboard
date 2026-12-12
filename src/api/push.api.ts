import { apiClient } from '@/api/client'
import type { ApiSuccessResponse } from '@/types/common'
import type {
  CreatePushSubscriptionPayload,
  DisablePushSubscriptionPayload,
  PushConfig,
  PushSubscriptionStatus,
} from '@/types/push'

export async function getPushConfig(): Promise<PushConfig> {
  const { data } = await apiClient.get<ApiSuccessResponse<PushConfig>>('/push/config')
  return data.data
}

export async function getPushStatus(): Promise<PushSubscriptionStatus> {
  const { data } = await apiClient.get<ApiSuccessResponse<PushSubscriptionStatus>>('/push/subscriptions')
  return data.data
}

export async function createPushSubscription(payload: CreatePushSubscriptionPayload): Promise<{ id: string }> {
  const { data } = await apiClient.post<ApiSuccessResponse<{ id: string }>>('/push/subscriptions', payload)
  return data.data
}

export async function disablePushSubscription(payload: DisablePushSubscriptionPayload): Promise<{ disabled: boolean }> {
  const { data } = await apiClient.delete<ApiSuccessResponse<{ disabled: boolean }>>('/push/subscriptions', { data: payload })
  return data.data
}

export async function sendTestPush(endpointHash: string): Promise<{ accepted: true }> {
  const { data } = await apiClient.post<ApiSuccessResponse<{ accepted: true }>>('/push/test', { endpointHash })
  return data.data
}
