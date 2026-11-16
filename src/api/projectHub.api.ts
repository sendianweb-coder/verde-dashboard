import { apiClient } from '@/api/client'
import type { ApiSuccessResponse, OffsetPaginatedResponse } from '@/types/common'
import type {
  CreateProjectOpeningPayload,
  CreateProjectTransferPayload,
  ProjectActivityRow,
  ProjectFinancials,
  ProjectHubOverview,
  ProjectOrderRow,
  ProjectPageQuery,
  ProjectProductCostRow,
  ProjectProductRow,
  ProjectRequestRow,
  ProjectTransferRow,
  ReconcileLotValuationPayload,
} from '@/types/projectHub'

export async function getProjectHub(id: string): Promise<ProjectHubOverview> {
  const { data } = await apiClient.get<ApiSuccessResponse<ProjectHubOverview>>(`/projects/${id}/hub`)
  return data.data
}

export async function getProjectSection<Row>(
  id: string,
  section: 'products' | 'activity' | 'requests' | 'orders',
  params?: ProjectPageQuery,
): Promise<OffsetPaginatedResponse<Row>> {
  const { data } = await apiClient.get<OffsetPaginatedResponse<Row>>(`/projects/${id}/${section}`, { params })
  return data
}

export const getProjectProducts = (id: string, params?: ProjectPageQuery) => getProjectSection<ProjectProductRow>(id, 'products', params)
export const getProjectActivity = (id: string, params?: ProjectPageQuery) => getProjectSection<ProjectActivityRow>(id, 'activity', params)
export const getProjectRequests = (id: string, params?: ProjectPageQuery) => getProjectSection<ProjectRequestRow>(id, 'requests', params)
export const getProjectOrders = (id: string, params?: ProjectPageQuery) => getProjectSection<ProjectOrderRow>(id, 'orders', params)

export async function getProjectProductCosts(id: string, params?: ProjectPageQuery): Promise<OffsetPaginatedResponse<ProjectProductCostRow>> {
  const { data } = await apiClient.get<OffsetPaginatedResponse<ProjectProductCostRow>>(`/projects/${id}/product-costs`, { params })
  return data
}

export async function getProjectFinancials(id: string, params?: ProjectPageQuery): Promise<ProjectFinancials> {
  const { data } = await apiClient.get<ApiSuccessResponse<ProjectFinancials>>(`/projects/${id}/financials`, { params })
  return data.data
}

export async function createProjectOpening(id: string, payload: CreateProjectOpeningPayload): Promise<ProjectTransferRow> {
  const { data } = await apiClient.post<ApiSuccessResponse<ProjectTransferRow>>(`/projects/${id}/opening`, payload)
  return data.data
}

export async function createProjectTransfer(payload: CreateProjectTransferPayload): Promise<ProjectTransferRow> {
  const { data } = await apiClient.post<ApiSuccessResponse<ProjectTransferRow>>('/project-transfers', payload)
  return data.data
}

export async function reconcileLotValuation(
  id: string,
  payload: ReconcileLotValuationPayload & { evidence: string },
): Promise<{ id: string; reconciled: boolean }> {
  const { data } = await apiClient.post<ApiSuccessResponse<{ id: string; reconciled: boolean }>>(`/projects/${id}/lot-valuations`, payload)
  return data.data
}
