import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import { getWebsiteOrder, getWebsiteOrders, importWebsiteOrdersPage, updateWebsiteOrderStatus } from '@/api/websiteOrders.api'
import { importWebsiteHistory } from '@/lib/websiteOrders'
import type { WebsiteOrderImportResult, WebsiteOrdersParams, WebsiteOrderStatus } from '@/types/websiteOrder'

export const websiteOrdersKeys = {
  all: ['website-orders'] as const,
  list: (params: WebsiteOrdersParams) => ['website-orders', 'list', params] as const,
  detail: (id: number) => ['website-orders', 'detail', id] as const,
}

export function useWebsiteOrders(params: WebsiteOrdersParams) {
  return useQuery({
    queryKey: websiteOrdersKeys.list(params),
    queryFn: () => getWebsiteOrders(params),
    staleTime: 15_000,
    refetchInterval: 30_000,
  })
}

export function useWebsiteOrder(id: number) {
  return useQuery({
    queryKey: websiteOrdersKeys.detail(id),
    queryFn: () => getWebsiteOrder(id),
    enabled: Number.isSafeInteger(id) && id > 0,
    staleTime: 15_000,
    refetchInterval: 30_000,
  })
}

export function useUpdateWebsiteOrderStatus() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, status }: { id: number; status: WebsiteOrderStatus }) => updateWebsiteOrderStatus(id, status),
    onSuccess: (order) => {
      queryClient.setQueryData(websiteOrdersKeys.detail(order.id), order)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: websiteOrdersKeys.all }),
  })
}

export function useImportWebsiteOrders() {
  const queryClient = useQueryClient()
  const stopRequested = useRef(false)
  const [progress, setProgress] = useState<WebsiteOrderImportResult | null>(null)
  useEffect(() => () => { stopRequested.current = true }, [])
  const mutation = useMutation({
    mutationFn: async () => {
      stopRequested.current = false
      await importWebsiteHistory(importWebsiteOrdersPage, setProgress, () => stopRequested.current, progress?.nextPage ?? 1)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: websiteOrdersKeys.all }),
  })
  return { ...mutation, progress, stop: () => { stopRequested.current = true } }
}
