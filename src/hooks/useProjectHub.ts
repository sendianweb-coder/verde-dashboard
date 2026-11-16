import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  createProjectOpening,
  createProjectTransfer,
  getProjectActivity,
  getProjectFinancials,
  getProjectHub,
  getProjectOrders,
  getProjectProductCosts,
  getProjectProducts,
  getProjectRequests,
  reconcileLotValuation,
} from '@/api/projectHub.api'
import type { ProjectPageQuery } from '@/types/projectHub'
import type {
  CreateProjectOpeningPayload,
  CreateProjectTransferPayload,
  ProjectActivityRow,
  ProjectFinancials,
  ProjectHubOverview,
  ProjectOrderRow,
  ProjectProductCostRow,
  ProjectProductRow,
  ProjectRequestRow,
  ReconcileLotValuationPayload,
} from '@/types/projectHub'
import { PROJECT_PAGE_SIZE } from '@/lib/projectHub/pagination'
import { accountsQueryKeys } from './useAccounts'
import { productsQueryKeys } from './useProducts'
import { requestsQueryKeys } from './useRequests'
import { projectsQueryKeys } from './useProjects'

export const projectHubQueryKeys = {
  hub: (id: string) => [...projectsQueryKeys.detail(id), 'hub'] as const,
  products: (id: string, params?: ProjectPageQuery) => [...projectsQueryKeys.detail(id), 'products', params] as const,
  activity: (id: string, params?: ProjectPageQuery) => [...projectsQueryKeys.detail(id), 'activity', params] as const,
  requests: (id: string, params?: ProjectPageQuery) => [...projectsQueryKeys.detail(id), 'requests', params] as const,
  orders: (id: string, params?: ProjectPageQuery) => [...projectsQueryKeys.detail(id), 'orders', params] as const,
  costs: (id: string, params?: ProjectPageQuery) => [...projectsQueryKeys.detail(id), 'costs', params] as const,
  financials: (id: string, params?: ProjectPageQuery) => [...projectsQueryKeys.detail(id), 'financials', params] as const,
}

export function useProjectHub(id: string) {
  return useQuery({
    queryKey: projectHubQueryKeys.hub(id),
    queryFn: () => getProjectHub(id),
    enabled: Boolean(id),
  })
}

/** Sections fetch on demand: pass `enabled` only while the section is visible. */
export function useProjectHubProducts(id: string, params?: ProjectPageQuery, enabled = true) {
  return useQuery({
    queryKey: projectHubQueryKeys.products(id, params),
    queryFn: () => getProjectProducts(id, params ?? { limit: PROJECT_PAGE_SIZE, offset: 0 }),
    enabled: Boolean(id) && enabled,
    placeholderData: (previous) => previous,
  })
}

export function useProjectHubActivity(id: string, params?: ProjectPageQuery, enabled = true) {
  return useQuery({
    queryKey: projectHubQueryKeys.activity(id, params),
    queryFn: () => getProjectActivity(id, params ?? { limit: PROJECT_PAGE_SIZE, offset: 0 }),
    enabled: Boolean(id) && enabled,
    placeholderData: (previous) => previous,
  })
}

export function useProjectHubRequests(id: string, params?: ProjectPageQuery, enabled = true) {
  return useQuery({
    queryKey: projectHubQueryKeys.requests(id, params),
    queryFn: () => getProjectRequests(id, params ?? { limit: PROJECT_PAGE_SIZE, offset: 0 }),
    enabled: Boolean(id) && enabled,
    placeholderData: (previous) => previous,
  })
}

export function useProjectHubOrders(id: string, params?: ProjectPageQuery, enabled = true) {
  return useQuery({
    queryKey: projectHubQueryKeys.orders(id, params),
    queryFn: () => getProjectOrders(id, params ?? { limit: PROJECT_PAGE_SIZE, offset: 0 }),
    enabled: Boolean(id) && enabled,
    placeholderData: (previous) => previous,
  })
}

export function useProjectHubFinancials(id: string, params?: ProjectPageQuery, enabled = true) {
  return useQuery({
    queryKey: projectHubQueryKeys.financials(id, params),
    queryFn: () => getProjectFinancials(id, params),
    enabled: Boolean(id) && enabled,
  })
}

export function useProjectProductCosts(id: string, params?: ProjectPageQuery, enabled = true) {
  return useQuery({
    queryKey: projectHubQueryKeys.costs(id, params),
    queryFn: () => getProjectProductCosts(id, params),
    enabled: Boolean(id) && enabled,
  })
}

/** Refresh every project hub view after an operational or financial mutation. */
export function invalidateProjectHub(queryClient: ReturnType<typeof useQueryClient>, id?: string) {
  void queryClient.invalidateQueries({ queryKey: id ? projectsQueryKeys.detail(id) : projectsQueryKeys.all })
}

export function useCreateProjectOpening(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateProjectOpeningPayload) => createProjectOpening(id, payload),
    // Opening counts activate tracking for this project; product, request, and order data stay unchanged.
    onSuccess: () => invalidateProjectHub(queryClient),
  })
}

export function useCreateProjectTransfer(fromProjectId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateProjectTransferPayload) => createProjectTransfer(payload),
    onSuccess: (transfer) => {
      invalidateProjectHub(queryClient, transfer.fromProjectId ?? undefined)
      invalidateProjectHub(queryClient, transfer.toProjectId ?? fromProjectId ?? undefined)
      void queryClient.invalidateQueries({ queryKey: accountsQueryKeys.all })
      // Warehouse-facing transfers (return, and corrections re-issuing or replaying them) recompute warehouse stock;
      // site-to-site lot moves leave product availability untouched.
      if (!transfer.fromProjectId || !transfer.toProjectId) {
        void queryClient.invalidateQueries({ queryKey: productsQueryKeys.all })
      }
      // Warehouse returns and their corrections update request item return counts; only items carrying requestItemId change request data.
      if (transfer.items.some((item) => item.requestItemId)) {
        void queryClient.invalidateQueries({ queryKey: requestsQueryKeys.all })
      }
    },
  })
}

export function useReconcileLotValuation(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: ReconcileLotValuationPayload & { evidence: string }) => reconcileLotValuation(id, payload),
    onSuccess: () => {
      invalidateProjectHub(queryClient, id)
      void queryClient.invalidateQueries({ queryKey: accountsQueryKeys.all })
      void queryClient.invalidateQueries({ queryKey: productsQueryKeys.all })
    },
  })
}

export type { ProjectActivityRow, ProjectFinancials, ProjectHubOverview, ProjectOrderRow, ProjectProductCostRow, ProjectProductRow, ProjectRequestRow }
