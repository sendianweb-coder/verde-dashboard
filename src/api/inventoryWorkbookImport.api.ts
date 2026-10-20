import { apiClient } from '@/api/client'
import type { ApiSuccessResponse } from '@/types/common'
import type {
  ImportJobStatus,
  ImportPreviewRequest,
  ImportPreviewSummary,
  ImportRowsQuery,
  ImportRowsResponse,
  ImportSourceRowsResponse,
  UploadInventoryWorkbookImportResult,
} from '@/types/inventoryWorkbookImport'

const BASE = '/inventory/workbook/imports'

export async function uploadInventoryWorkbookImport(file: File): Promise<UploadInventoryWorkbookImportResult> {
  const formData = new FormData()
  formData.append('file', file)

  const { data } = await apiClient.post<ApiSuccessResponse<UploadInventoryWorkbookImportResult>>(BASE, formData, {
    // Clear the shared JSON default so Axios preserves the multipart boundary.
    headers: { 'Content-Type': undefined },
  })

  return data.data
}

export async function getInventoryImportJob(jobId: string): Promise<ImportJobStatus> {
  const { data } = await apiClient.get<ApiSuccessResponse<ImportJobStatus>>(`${BASE}/${encodeURIComponent(jobId)}`)
  return data.data
}

export async function getInventoryImportSourceRows(
  jobId: string,
  params: { sheetIndex: number; offset?: number; limit?: number },
): Promise<ImportSourceRowsResponse> {
  const { data } = await apiClient.get<ApiSuccessResponse<ImportSourceRowsResponse>>(
    `${BASE}/${encodeURIComponent(jobId)}/source-rows`,
    { params },
  )
  return data.data
}

export async function previewInventoryWorkbookImport(
  jobId: string,
  payload: ImportPreviewRequest,
): Promise<ImportPreviewSummary> {
  const { data } = await apiClient.post<ApiSuccessResponse<ImportPreviewSummary>>(
    `${BASE}/${encodeURIComponent(jobId)}/preview`,
    payload,
  )
  return data.data
}

export async function getInventoryImportRows(jobId: string, params: ImportRowsQuery = {}): Promise<ImportRowsResponse> {
  const { data } = await apiClient.get<ApiSuccessResponse<ImportRowsResponse>>(
    `${BASE}/${encodeURIComponent(jobId)}/rows`,
    { params },
  )
  return data.data
}

export async function commitInventoryWorkbookImport(
  jobId: string,
  payload: { revision: number; skipInvalid: boolean },
): Promise<ImportJobStatus> {
  const { data } = await apiClient.post<ApiSuccessResponse<ImportJobStatus>>(
    `${BASE}/${encodeURIComponent(jobId)}/commit`,
    payload,
  )
  return data.data
}

export async function retryInventoryWorkbookImport(jobId: string): Promise<ImportJobStatus> {
  const { data } = await apiClient.post<ApiSuccessResponse<ImportJobStatus>>(
    `${BASE}/${encodeURIComponent(jobId)}/retry`,
  )
  return data.data
}

export async function downloadInventoryImportErrors(jobId: string): Promise<void> {
  const response = await apiClient.get<Blob>(`${BASE}/${encodeURIComponent(jobId)}/errors`, {
    responseType: 'blob',
  })
  const url = URL.createObjectURL(response.data)
  const link = document.createElement('a')
  link.href = url
  link.download = `workbook-import-${jobId}-errors.csv`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
