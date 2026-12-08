import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  adjustStock,
  createProduct,
  deactivateProduct,
  getAllProducts,
  getProductById,
  getProductEditFields,
  getProducts,
  getStockMovements,
  getWooCommerceSyncStatus,
  resolveScannedProducts,
  retryProductWordPressSync,
  syncWooCommerceProducts,
  updateProductCosting,
  type GetProductsParams,
  updateProduct,
  verifyProductGallery,
} from '@/api/products.api'
import { invalidateProductAndWorkbookCaches } from '@/lib/queryInvalidation'
import type {
  CreateProductPayload,
  ResolveScannedProductsPayload,
  StockAdjustmentPayload,
  SyncWooCommerceProductsParams,
  UpdateProductCostingPayload,
  UpdateProductPayload,
} from '@/types/product'

const PRODUCTS_LIST_STALE_TIME = 60_000
const PRODUCTS_DETAIL_STALE_TIME = 30_000

export const productsQueryKeys = {
  all: ['products'] as const,
  list: (params?: GetProductsParams) => ['products', 'list', params] as const,
  paginatedList: (params?: GetProductsParams) => ['products', 'paginated-list', params] as const,
  detail: (id: string) => ['products', 'detail', id] as const,
  movements: (id: string) => ['products', 'movements', id] as const,
  editFields: (id: string) => ['products', 'edit-fields', id] as const,
  syncStatus: ['products', 'sync-status', 'woocommerce'] as const,
}

export function useProducts(params?: GetProductsParams, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: productsQueryKeys.list(params),
    queryFn: () => getAllProducts(params),
    staleTime: PRODUCTS_LIST_STALE_TIME,
    enabled: options?.enabled ?? true,
  })
}

export function usePaginatedProducts(params?: GetProductsParams) {
  return useQuery({
    queryKey: productsQueryKeys.paginatedList(params),
    queryFn: () => getProducts(params),
    staleTime: PRODUCTS_LIST_STALE_TIME,
  })
}

export function useProduct(id: string) {
  return useQuery({
    queryKey: productsQueryKeys.detail(id),
    queryFn: () => getProductById(id),
    enabled: Boolean(id),
    staleTime: PRODUCTS_DETAIL_STALE_TIME,
  })
}

export function useProductEditFields(id: string, enabled = true) {
  return useQuery({
    queryKey: productsQueryKeys.editFields(id),
    queryFn: () => getProductEditFields(id),
    enabled: Boolean(id) && enabled,
    staleTime: PRODUCTS_DETAIL_STALE_TIME,
  })
}

export function useProductMovements(id: string) {
  return useQuery({
    queryKey: productsQueryKeys.movements(id),
    queryFn: () => getStockMovements(id),
    enabled: Boolean(id),
    staleTime: PRODUCTS_DETAIL_STALE_TIME,
  })
}

export function useWooCommerceSyncStatus() {
  return useQuery({
    queryKey: productsQueryKeys.syncStatus,
    queryFn: getWooCommerceSyncStatus,
    staleTime: PRODUCTS_DETAIL_STALE_TIME,
  })
}

export function useResolveScannedProducts() {
  return useMutation({
    mutationFn: (payload: ResolveScannedProductsPayload) => resolveScannedProducts(payload),
  })
}

export function useCreateProduct() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: CreateProductPayload) => createProduct(payload),
    onSuccess: () => {
      void invalidateProductAndWorkbookCaches(queryClient)
    },
  })
}

export function useVerifyProductGallery() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, expectedUpdatedAt }: { id: string; expectedUpdatedAt: string }) => verifyProductGallery(id, expectedUpdatedAt),
    onSuccess: (product, variables) => {
      queryClient.setQueryData(productsQueryKeys.detail(variables.id), product)
      void invalidateProductAndWorkbookCaches(queryClient)
    },
  })
}

interface UpdateProductMutationPayload {
  id: string
  payload: UpdateProductPayload
}

export function useUpdateProduct() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, payload }: UpdateProductMutationPayload) => updateProduct(id, payload),
    onSuccess: (result, variables) => {
      queryClient.setQueryData(productsQueryKeys.detail(variables.id), result.product)
      void invalidateProductAndWorkbookCaches(queryClient)
      void queryClient.invalidateQueries({ queryKey: productsQueryKeys.editFields(variables.id) })
    },
  })
}

interface UpdateProductCostingMutationPayload {
  id: string
  payload: UpdateProductCostingPayload
}

export function useUpdateProductCosting() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, payload }: UpdateProductCostingMutationPayload) => updateProductCosting(id, payload),
    onSuccess: (product, variables) => {
      queryClient.setQueryData(productsQueryKeys.detail(variables.id), product)
      void invalidateProductAndWorkbookCaches(queryClient)
    },
  })
}

export function useRetryProductWordPressSync() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (auditId: string) => retryProductWordPressSync(auditId),
    onSuccess: () => {
      void invalidateProductAndWorkbookCaches(queryClient)
    },
  })
}

export function useDeactivateProduct() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (id: string) => deactivateProduct(id),
    onSuccess: () => {
      void invalidateProductAndWorkbookCaches(queryClient)
    },
  })
}

interface AdjustStockMutationPayload {
  id: string
  payload: StockAdjustmentPayload
}

export function useAdjustStock() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, payload }: AdjustStockMutationPayload) => adjustStock(id, payload),
    onSuccess: (_updatedProduct, variables) => {
      void invalidateProductAndWorkbookCaches(queryClient)
      void queryClient.invalidateQueries({ queryKey: productsQueryKeys.movements(variables.id) })
    },
  })
}

export function useSyncWooCommerceProducts() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (params?: SyncWooCommerceProductsParams) => syncWooCommerceProducts(params),
    onSuccess: () => {
      void invalidateProductAndWorkbookCaches(queryClient)
      void queryClient.invalidateQueries({ queryKey: productsQueryKeys.syncStatus })
    },
  })
}
