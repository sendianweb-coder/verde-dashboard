export type ProductDecimal = number | string
export type StockMovementType = 'PURCHASE' | 'CUSTOMER_ORDER' | 'INTERNAL_USE' | 'ADJUSTMENT' | 'RETURN'
export type ProductStockStatus = 'instock' | 'outofstock'
export type ProductCatalogVisibility = 'visible' | 'hidden'

export type ProductRecord = Record<string, unknown>

export interface ProductCategoryRef {
  id: string
  name: string
}

export interface ProductImageInput {
  url: string
  altText?: string | null
}

export interface ProductImage extends ProductImageInput {
  id: string
  sortOrder: number
  attachmentId?: number | null
  siteUrl?: string | null
}

export type ProductEditImageInput = { key: string } | { url: string } | { uploadId: string }

export type ScanResolveStatus = 'RESOLVED' | 'INVALID_PAYLOAD' | 'NOT_FOUND' | 'INACTIVE' | 'OUT_OF_STOCK'

export interface ScannedProduct {
  id: string
  sku: string
  name: string
  imageUrl: string | null
  unitOfMeasure: string | null
  category: ProductCategoryRef | null
  totalQuantity: number
  reservedQuantity: number
  availableQuantity: number
  stockStatus: ProductStockStatus | null
  isActive: boolean
  published: boolean
}

export interface ResolvedScanItem {
  input: string
  sku?: string
  status: ScanResolveStatus
  quantity: number
  product?: ScannedProduct
  message?: string
}

export interface ResolveScannedProductsPayload {
  codes: string[]
  mode?: 'sku'
}

export interface ResolveScannedProductsResponse {
  items: ResolvedScanItem[]
  summary: {
    total: number
    resolved: number
    invalid: number
    notFound: number
    inactive: number
    outOfStock: number
  }
}

export interface Product {
  id: string
  woocommerceId: number | null
  name: string
  sku: string
  slug: string | null
  description: string | null
  shortDescription: string | null
  price?: ProductDecimal
  regularPrice: ProductDecimal | null
  salePrice?: ProductDecimal | null
  costPrice?: ProductDecimal | null
  sellingPrice?: ProductDecimal | null
  costMethod?: string
  totalQuantity: number
  reservedQuantity: number
  availableQuantity: number
  stockStatus: ProductStockStatus | null
  lowStockAmount: number | null
  backordersAllowed: boolean
  categoryId: string | null
  category: ProductCategoryRef | null
  imageUrl: string | null
  images?: ProductImage[]
  galleryRevision?: number
  galleryHydrationStatus?: 'UNKNOWN' | 'COMPLETE'
  isActive: boolean
  published: boolean
  featured: boolean
  catalogVisibility: ProductCatalogVisibility | null
  tags: string | null
  brand: string | null
  height: string | null
  potSize: string | null
  unitOfMeasure: string | null
  latinName: string | null
  shape: string | null
  origin: string | null
  colorType: string | null
  variety?: string | null
  grade?: string | null
  potType: string | null
  supplierName?: string | null
  weightKg: ProductDecimal | null
  lengthCm: ProductDecimal | null
  widthCm: ProductDecimal | null
  heightCm: ProductDecimal | null
  position: number | null
  allowReviews: boolean
  purchaseNote: string | null
  shippingClass: string | null
  attributes: ProductRecord | null
  meta: ProductRecord | null
  lastSyncedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface StockMovementActor {
  id: string
  name: string
}

export interface StockMovement {
  id: string
  productId: string
  type: StockMovementType
  delta: number
  referenceId: string | null
  requestReference: string | null
  note: string | null
  actor: StockMovementActor | null
  createdAt: string
}

export interface SyncError {
  woocommerceId: number | null
  sku: string | null
  message: string
}

export interface WooCommerceSyncResponse {
  processed: number
  created: number
  updated: number
  skipped: number
  failed: number
  errors: SyncError[]
}

export interface IntegrationSyncState {
  id: string
  provider: 'woocommerce'
  lastFullSyncAt: string | null
  lastWebhookAt: string | null
  lastSuccessfulRunAt: string | null
  lastErrorAt: string | null
  lastErrorMessage: string | null
  failedItemsCount: number
  createdAt: string
  updatedAt: string
}

export interface SyncWooCommerceProductsParams {
  modifiedAfter?: string
}

export interface CreateProductPayload {
  name: string
  sku: string
  price?: number
  categoryId?: string
  totalQuantity?: number
  imageUrl?: string
  images?: ProductImageInput[]
  substituteProductIds?: string[]
  woocommerceId?: number
  description?: string
  shortDescription?: string
  regularPrice?: number
  costPrice?: number | null
  salePrice?: number | null
  stockStatus?: ProductStockStatus
  lowStockAmount?: number | null
  backordersAllowed?: boolean
  published?: boolean
  featured?: boolean
  catalogVisibility?: ProductCatalogVisibility
  tags?: string
  brand?: string
  height?: string
  potSize?: string
  unitOfMeasure?: string
  latinName?: string
  shape?: string
  origin?: string
  colorType?: string
  variety?: string
  grade?: string
  potType?: string
  supplierName?: string
  weightKg?: number | null
  lengthCm?: number | null
  widthCm?: number | null
  heightCm?: number | null
  position?: number | null
  allowReviews?: boolean
  purchaseNote?: string
  shippingClass?: string
}

export interface UpdateProductPayload {
  expectedUpdatedAt: string
  images?: ProductEditImageInput[]
  expectedGalleryRevision?: number
  name?: string
  sku?: string
  price?: number
  categoryId?: string | null
  isActive?: boolean
  imageUrl?: string | null
  description?: string | null
  shortDescription?: string | null
  slug?: string | null
  regularPrice?: number
  salePrice?: number | null
  lowStockAmount?: number | null
  backordersAllowed?: boolean
  published?: boolean
  featured?: boolean
  catalogVisibility?: ProductCatalogVisibility | null
  tags?: string | null
  brand?: string | null
  height?: string | null
  potSize?: string | null
  unitOfMeasure?: string | null
  latinName?: string | null
  shape?: string | null
  origin?: string | null
  colorType?: string | null
  potType?: string | null
  weightKg?: number | null
  lengthCm?: number | null
  widthCm?: number | null
  heightCm?: number | null
  position?: number | null
  allowReviews?: boolean
  purchaseNote?: string | null
  shippingClass?: string | null
  attributes?: ProductRecord | null
  meta?: ProductRecord | null
}

export interface ProductEditFields {
  salePrice: ProductDecimal | null
}

export interface ProductWordPressSyncResult {
  status: 'disabled' | 'created' | 'updated' | 'failed'
  auditId?: string
  message?: string
}

export interface UpdateProductResult {
  product: Product
  wordPressSync?: ProductWordPressSyncResult
}

export interface UpdateProductCostingPayload {
  expectedUpdatedAt: string
  costPrice?: number | null
  sellingPrice?: number | null
}

export interface StockAdjustmentPayload {
  delta: number
  note?: string
}
