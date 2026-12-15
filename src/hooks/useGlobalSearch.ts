import { useQuery } from '@tanstack/react-query'

import { searchGlobal } from '@/api/search.api'
import type { UserRole } from '@/types/auth'

export function useGlobalSearch(userId: string, role: UserRole, query: string, enabled: boolean) {
  return useQuery({
    queryKey: ['global-search', userId, role, query],
    queryFn: ({ signal }) => searchGlobal(query, signal),
    enabled: enabled && query.length >= 2 && query.length <= 100,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
}
