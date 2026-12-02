import { useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  commitInventoryWorkbookImport,
  downloadInventoryImportErrors,
  getInventoryImportJob,
  getInventoryImportRows,
  getInventoryImportSourceRows,
  previewInventoryWorkbookImport,
  retryInventoryWorkbookImport,
  uploadInventoryImportImages,
  uploadInventoryWorkbookImport,
} from '@/api/inventoryWorkbookImport.api'
import { categoriesQueryKeys } from '@/hooks/useCategories'
import { inventoryWorkbookQueryKeys } from '@/hooks/useInventoryWorkbook'
import { productsQueryKeys } from '@/hooks/useProducts'
import type {
  ImportImageUploadEntry,
  ImportJobStatus,
  ImportPreviewRequest,
  ImportRowsQuery,
  ImportRowStatus,
} from '@/types/inventoryWorkbookImport'

const TERMINAL_STATUSES = new Set(['COMPLETED', 'PARTIAL', 'FAILED'])
const POLL_INTERVAL_MS = 2_000

export const inventoryImportQueryKeys = {
  all: ['inventory-workbook-import'] as const,
  job: (jobId: string) => ['inventory-workbook-import', 'job', jobId] as const,
  rows: (jobId: string, params: ImportRowsQuery) =>
    ['inventory-workbook-import', 'rows', jobId, params] as const,
}

const invalidateInventoryCaches = (queryClient: ReturnType<typeof useQueryClient>) => {
  void Promise.all([
    queryClient.invalidateQueries({ queryKey: inventoryWorkbookQueryKeys.all }),
    queryClient.invalidateQueries({ queryKey: categoriesQueryKeys.all }),
    queryClient.invalidateQueries({ queryKey: productsQueryKeys.all }),
  ])
}

export function useInventoryImportJob(jobId: string | null, enabled = true) {
  const queryClient = useQueryClient()
  const previousStatus = useRef<string | undefined>(undefined)

  const query = useQuery({
    queryKey: inventoryImportQueryKeys.job(jobId ?? 'none'),
    queryFn: () => getInventoryImportJob(jobId as string),
    enabled: enabled && Boolean(jobId),
    retry: false,
    refetchInterval: (current) =>
      current.state.data?.status === 'PROCESSING' ? POLL_INTERVAL_MS : false,
  })

  const status = query.data?.status

  useEffect(() => {
    if (status && TERMINAL_STATUSES.has(status) && previousStatus.current !== status) {
      invalidateInventoryCaches(queryClient)
    }
    previousStatus.current = status
  }, [queryClient, status])

  return query
}

export function useInventoryImportSourceRows(
  jobId: string | null,
  params: { sheetIndex?: number; status?: ImportRowsQuery['status']; offset?: number; limit?: number },
  enabled = true,
) {
  return useQuery({
    queryKey: ['inventory-workbook-import', 'source-rows', jobId ?? 'none', params],
    queryFn: () => getInventoryImportSourceRows(jobId as string, params),
    enabled: enabled && Boolean(jobId),
    retry: false,
  })
}

export function useInventoryImportRows(jobId: string | null, params: ImportRowsQuery, enabled = true) {
  return useQuery({
    queryKey: inventoryImportQueryKeys.rows(jobId ?? 'none', params),
    queryFn: () => getInventoryImportRows(jobId as string, params),
    enabled: enabled && Boolean(jobId),
    retry: false,
  })
}

export function useUploadInventoryWorkbookImport() {
  return useMutation({
    mutationFn: (file: File) => uploadInventoryWorkbookImport(file),
    retry: false,
  })
}

export function useUploadInventoryImportImages() {
  return useMutation({
    mutationFn: ({ jobId, entries }: { jobId: string; entries: ImportImageUploadEntry[] }) =>
      uploadInventoryImportImages(jobId, entries),
    retry: false,
  })
}

export function usePreviewInventoryWorkbookImport(jobId: string | null) {
  return useMutation({
    mutationFn: (payload: ImportPreviewRequest) => previewInventoryWorkbookImport(jobId as string, payload),
    retry: false,
  })
}

export function useCommitInventoryWorkbookImport(jobId: string | null) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: { revision: number; skipInvalid: boolean }) =>
      commitInventoryWorkbookImport(jobId as string, payload),
    retry: false,
    onSuccess: (job: ImportJobStatus) => {
      queryClient.setQueryData(inventoryImportQueryKeys.job(job.id), job)
      invalidateInventoryCaches(queryClient)
    },
  })
}

export function useRetryInventoryWorkbookImport(jobId: string | null) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: () => retryInventoryWorkbookImport(jobId as string),
    retry: false,
    onSuccess: (job: ImportJobStatus) => {
      queryClient.setQueryData(inventoryImportQueryKeys.job(job.id), job)
      invalidateInventoryCaches(queryClient)
    },
  })
}

export function useDownloadInventoryImportErrors() {
  return useMutation({
    mutationFn: (jobId: string) => downloadInventoryImportErrors(jobId),
    retry: false,
  })
}

export type { ImportRowStatus }
