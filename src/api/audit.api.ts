import { apiClient } from '@/api/client'
import type { AuditLogEntry } from '@/types/audit'
import type { PaginatedResponse } from '@/types/common'

export interface GetAuditLogsParams {
  /** `security` is served to super admins only; the API returns 403 otherwise. */
  view?: 'business' | 'security'
  page?: number
  limit?: number
  actorId?: string
  module?: string
  action?: string
  outcome?: 'SUCCESS' | 'FAILURE'
  from?: string
  to?: string
}

export async function getAuditLogs(params?: GetAuditLogsParams): Promise<PaginatedResponse<AuditLogEntry>> {
  const { data } = await apiClient.get<PaginatedResponse<AuditLogEntry>>('/audit', { params })
  return data
}
