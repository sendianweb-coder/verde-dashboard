import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { createCategory } from '@/api/categories.api'
import {
  archiveInventoryWorkbookRow,
  createInventoryGridProduct,
  getInventoryWorkbook,
  linkGalleryUploads,
  mutateProductGallery,
  retryGallerySync,
  saveInventoryWorkbook,
  saveInventoryWorkbookChanges,
  uploadGalleryImage,
  uploadStagedInventoryImage,
} from '@/api/inventoryWorkbook.api'
import { categoriesQueryKeys } from '@/hooks/useCategories'
import { invalidateProductAndWorkbookCaches } from '@/lib/queryInvalidation'
import type {
  ArchiveInventoryWorkbookRowPayload,
  CreateInventoryGridProductPayload,
  GalleryLinkPayload,
  GalleryMutationRequest,
  GalleryUploadPayload,
  UploadStagedInventoryImagePayload,
} from '@/types/inventoryWorkbook'
import type { CreateCategoryPayload } from '@/types/category'
import type { UserRole } from '@/types/auth'
import { useAuthStore } from '@/store/authStore'

const INVENTORY_WORKBOOK_STALE_TIME = 30_000

export const inventoryWorkbookQueryKeys = {
  all: ['inventory-workbook'] as const,
  workbook: (role: UserRole | null) => ['inventory-workbook', 'workbook', role ?? 'anonymous'] as const,
  category: (category: string, role: UserRole | null) => ['inventory-workbook', 'category', category, role ?? 'anonymous'] as const,
}

export function useInventoryWorkbook(category?: string) {
  const role = useAuthStore((state) => state.role)
  return useQuery({
    queryKey: category ? inventoryWorkbookQueryKeys.category(category, role) : inventoryWorkbookQueryKeys.workbook(role),
    queryFn: () => getInventoryWorkbook(category ? { category } : { categories: 'all' }),
    enabled: Boolean(role) && (category === undefined || Boolean(category)),
    staleTime: INVENTORY_WORKBOOK_STALE_TIME,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
}

const markInventoryCachesStale = (queryClient: ReturnType<typeof useQueryClient>) => {
  void Promise.all([
    invalidateProductAndWorkbookCaches(queryClient),
    queryClient.invalidateQueries({ queryKey: categoriesQueryKeys.all }),
  ])
}

export function useArchiveInventoryWorkbookRow() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: ArchiveInventoryWorkbookRowPayload) => archiveInventoryWorkbookRow(payload),
    retry: false,
    onSuccess: () => markInventoryCachesStale(queryClient),
  })
}

export function useCreateInventoryGridProduct() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: CreateInventoryGridProductPayload) => createInventoryGridProduct(payload),
    retry: false,
    onSuccess: () => markInventoryCachesStale(queryClient),
  })
}

export function useUploadStagedInventoryImage() {
  return useMutation({
    mutationFn: (payload: UploadStagedInventoryImagePayload) => uploadStagedInventoryImage(payload),
    retry: false,
  })
}

export function useUploadGalleryImage() {
  return useMutation({
    mutationFn: (payload: GalleryUploadPayload) => uploadGalleryImage(payload),
    retry: false,
  })
}

export function useLinkGalleryUploads() {
  return useMutation({
    mutationFn: (payload: GalleryLinkPayload) => linkGalleryUploads(payload),
    retry: false,
  })
}

export function useMutateProductGallery() {
  return useMutation({
    mutationFn: (payload: GalleryMutationRequest) => mutateProductGallery(payload),
    retry: false,
  })
}

export function useRetryGallerySync() {
  return useMutation({
    mutationFn: (rowToken: string) => retryGallerySync({ rowToken }),
    retry: false,
  })
}

export function useCreateInventoryGridCategory() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: CreateCategoryPayload) => createCategory(payload),
    retry: false,
    onSuccess: () => markInventoryCachesStale(queryClient),
  })
}

export function useSaveInventoryWorkbook() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: saveInventoryWorkbook,
    onSuccess: () => markInventoryCachesStale(queryClient),
  })
}

export function useSaveInventoryWorkbookChanges() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: saveInventoryWorkbookChanges,
    retry: (failureCount, error: unknown) => {
      const status = typeof error === 'object' && error !== null && 'response' in error
        ? (error as { response?: { status?: number } }).response?.status
        : undefined

      if (status && status < 500) {
        return false
      }

      return failureCount < 2
    },
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 5000),
    onSuccess: () => markInventoryCachesStale(queryClient),
  })
}
