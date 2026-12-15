import { apiClient } from '@/api/client'
import type { ApiSuccessResponse, OffsetPaginatedResponse } from '@/types/common'
import type {
  CreateProductPayload,
  Product,
  ProductStockStatus,
  ProductWordPressSyncResult,
  ResolveScannedProductsPayload,
  ResolveScannedProductsResponse,
  IntegrationSyncState,
  StockAdjustmentPayload,
  StockMovement,
  SyncWooCommerceProductsParams,
  UpdateProductCostingPayload,
  UpdateProductPayload,
  UpdateProductResult,
  WooCommerceSyncResponse,
} from '@/types/product'

export interface GetProductsParams {
  categoryId?: string
  featured?: 'true' | 'false'
  published?: 'true' | 'false'
  stockStatus?: ProductStockStatus
  search?: string
  stockHealth?: 'healthy' | 'low' | 'critical' | 'outofstock'
  minPrice?: string
  maxPrice?: string
  minAvailable?: string
  reservedOnly?: boolean
  sort?: string
  facets?: boolean
  limit?: number
  offset?: number
}

export interface ProductCatalogFacets {
  categories: Array<{ categoryId: string | null; count: number }>
  stock: Record<'healthy' | 'low' | 'critical' | 'outofstock', number>
  categoryTotal: number
  stockTotal: number
}
export type ProductCatalogResponse = OffsetPaginatedResponse<Product> & { facets?: ProductCatalogFacets }

const MAX_PRODUCTS_PAGE_SIZE = 100

export async function getProducts(params?: GetProductsParams): Promise<ProductCatalogResponse> {
  const { data } = await apiClient.get<ProductCatalogResponse>('/products', { params })
  return data
}

export async function getAllProducts(params?: Omit<GetProductsParams, 'limit' | 'offset'>): Promise<Product[]> {
  const products: Product[] = []
  let offset = 0
  let total = 0

  do {
    const response = await getProducts({
      ...params,
      limit: MAX_PRODUCTS_PAGE_SIZE,
      offset,
    })

    products.push(...response.data)
    total = response.pagination.total
    offset += response.pagination.limit

    if (response.data.length === 0) {
      break
    }
  } while (products.length < total)

  return products
}

export async function getProductById(id: string): Promise<Product> {
  const { data } = await apiClient.get<ApiSuccessResponse<Product>>(`/products/${id}`)
  return data.data
}

export async function resolveScannedProducts(
  payload: ResolveScannedProductsPayload,
): Promise<ResolveScannedProductsResponse> {
  const { data } = await apiClient.post<ApiSuccessResponse<ResolveScannedProductsResponse>>('/products/scan/resolve', payload)
  return data.data
}

export async function createProduct(payload: CreateProductPayload): Promise<Product> {
  const { data } = await apiClient.post<ApiSuccessResponse<Product>>('/products', payload)
  return data.data
}

export async function verifyProductGallery(id: string, expectedUpdatedAt: string): Promise<Product> {
  const { data } = await apiClient.post<ApiSuccessResponse<Product>>(`/products/${id}/gallery/verify`, { expectedUpdatedAt })
  return data.data
}

export async function updateProduct(id: string, payload: UpdateProductPayload): Promise<UpdateProductResult> {
  const { data } = await apiClient.patch<ApiSuccessResponse<Product> & { wordPressSync?: ProductWordPressSyncResult }>(
    `/products/${id}`,
    payload,
  )
  return { product: data.data, wordPressSync: data.wordPressSync }
}

export async function updateProductCosting(id: string, payload: UpdateProductCostingPayload): Promise<Product> {
  const { data } = await apiClient.patch<ApiSuccessResponse<Product>>(`/products/${id}/costing`, payload)
  return data.data
}

export async function retryProductWordPressSync(auditId: string): Promise<ProductWordPressSyncResult> {
  const { data } = await apiClient.post<ApiSuccessResponse<ProductWordPressSyncResult>>(`/products/sync/audits/${auditId}/retry`)
  return data.data
}

export async function deleteProduct(id: string): Promise<void> {
  await apiClient.delete(`/products/${id}`)
}

export async function adjustStock(id: string, payload: StockAdjustmentPayload): Promise<Product> {
  const { data } = await apiClient.patch<ApiSuccessResponse<Product>>(`/products/${id}/stock`, payload)
  return data.data
}

export async function getStockMovements(id: string): Promise<StockMovement[]> {
  const { data } = await apiClient.get<ApiSuccessResponse<StockMovement[]>>(`/products/${id}/movements`)
  return data.data
}

export async function syncWooCommerceProducts(
  params?: SyncWooCommerceProductsParams,
): Promise<WooCommerceSyncResponse> {
  const { data } = await apiClient.request<ApiSuccessResponse<WooCommerceSyncResponse>>({
    method: 'post',
    url: '/products/sync/woocommerce',
    params,
  })
  return data.data
}

export async function getWooCommerceSyncStatus(): Promise<IntegrationSyncState> {
  const { data } = await apiClient.get<ApiSuccessResponse<IntegrationSyncState>>('/products/sync/woocommerce/status')
  return data.data
}

export async function deactivateProduct(id: string): Promise<void> {
  await apiClient.delete(`/products/${id}`)
}
