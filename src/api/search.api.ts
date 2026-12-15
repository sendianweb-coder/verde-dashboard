import { apiClient } from '@/api/client'
import type { ApiSuccessResponse } from '@/types/common'
import type { GlobalSearchResult } from '@/types/search'

export async function searchGlobal(q: string, signal?: AbortSignal): Promise<GlobalSearchResult[]> {
  const { data } = await apiClient.get<ApiSuccessResponse<{ results: GlobalSearchResult[] }>>('/search', {
    params: { q },
    signal,
  })
  return data.data.results
}
