import { apiClient } from '@/api/client'
import type { ApiSuccessResponse } from '@/types/common'
import type { WebsiteOrderDetail, WebsiteOrderImportResult, WebsiteOrdersParams, WebsiteOrdersResult, WebsiteOrderStatus } from '@/types/websiteOrder'

export async function getWebsiteOrders(params: WebsiteOrdersParams): Promise<WebsiteOrdersResult> {
  const { data } = await apiClient.get<WebsiteOrdersResult>('/website-orders', { params })
  return data
}

export async function getWebsiteOrder(id: number): Promise<WebsiteOrderDetail> {
  const { data } = await apiClient.get<ApiSuccessResponse<WebsiteOrderDetail>>(`/website-orders/${id}`)
  return data.data
}

export async function updateWebsiteOrderStatus(id: number, status: WebsiteOrderStatus): Promise<WebsiteOrderDetail> {
  const { data } = await apiClient.patch<ApiSuccessResponse<WebsiteOrderDetail>>(`/website-orders/${id}/status`, { status })
  return data.data
}

export async function importWebsiteOrdersPage(page: number): Promise<WebsiteOrderImportResult> {
  const { data } = await apiClient.post<ApiSuccessResponse<WebsiteOrderImportResult>>('/website-orders/sync', { page, limit: 50 })
  return data.data
}
