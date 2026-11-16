import type { QueryClient } from '@tanstack/react-query'

export function invalidateProductAndWorkbookCaches(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['products'] }),
    queryClient.invalidateQueries({ queryKey: ['inventory-workbook'], refetchType: 'none' }),
  ])
}
