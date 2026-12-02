export type ImportField =
  | 'sku'
  | 'name'
  | 'latinName'
  | 'potSize'
  | 'height'
  | 'unitOfMeasure'
  | 'shape'
  | 'origin'
  | 'colorType'
  | 'variety'
  | 'grade'
  | 'potType'
  | 'supplierName'
  | 'description'
  | 'shortDescription'
  | 'price'
  | 'salePrice'
  | 'costPrice'
  | 'sellingPrice'
  | 'totalQuantity'
  | 'lowStockAmount'
  | 'backordersAllowed'
  | 'published'
  | 'featured'
  | 'catalogVisibility'
  | 'tags'
  | 'brand'
  | 'weightKg'
  | 'lengthCm'
  | 'widthCm'
  | 'heightCm'
  | 'position'
  | 'allowReviews'
  | 'purchaseNote'
  | 'shippingClass'
  | 'imageUrl'

export type ImportCellType = 'string' | 'number' | 'boolean' | 'date' | 'error' | 'formula' | 'merged' | 'empty'

export interface ImportCell {
  column: number
  type: ImportCellType
  value?: string | number | boolean
  formula?: string
  error?: string
}

export interface ImportSourceRow {
  rowIndex: number
  cells: ImportCell[]
}

export interface ImportSheetColumn {
  index: number
  letter: string
  header: string
}

export interface UploadedSheet {
  index: number
  name: string
  hidden: boolean
  nonEmptyRowCount: number
  columns: ImportSheetColumn[]
  sampleRows: ImportSourceRow[]
}

export interface UploadedImportJob {
  id: string
  status: string
  format: string
  sourceFileName: string | null
  totalRows: number
  createdAt: string
  expiresAt: string | null
}

export interface UploadInventoryWorkbookImportResult {
  job: UploadedImportJob
  sheets: UploadedSheet[]
}

export type ImportCategoryRef =
  | { mode: 'existing'; categoryId: string }
  | { mode: 'new'; name: string; parentId?: string | null }

export type ImportMappingSource = { columnIndex: number } | { constant: string | number | boolean }

export interface ImportSheetMapping {
  field: ImportField
  source: ImportMappingSource
}

export type ImportPriceFormat = 'plain' | 'currency'

export interface ImportSheetConfig {
  sheetIndex: number
  headerRowIndex: number
  category: ImportCategoryRef
  mappings: ImportSheetMapping[]
  priceFormat?: ImportPriceFormat
  nameFallbackColumnIndex?: number | null
}

export interface ImportPreviewRequest {
  sheets: ImportSheetConfig[]
}

export interface ImportRowError {
  field?: ImportField
  code: string
  message: string
}

export type ImportRowStatus = 'PENDING' | 'CREATE' | 'DUPLICATE' | 'INVALID' | 'CREATED' | 'FAILED' | 'SKIPPED'

export interface ImportRowPreview {
  sheetIndex: number
  sheetName: string
  rowIndex: number
  status: ImportRowStatus
  sku?: string
  errors: ImportRowError[]
  productId?: string
  payload?: Record<string, unknown>
  imageStatus?: 'UPLOADED' | 'FAILED'
  imageUrl?: string
}

export interface ImportImageCounts {
  total: number
  uploaded: number
  failed: number
}

export interface ImportPreviewSummary {
  job: {
    id: string
    revision: number
    status: string
    totalRows: number
    processedRows: number
  }
  summary: {
    create: number
    duplicate: number
    invalid: number
    skipped: number
    total: number
  }
  images?: ImportImageCounts
  syncEnabled: boolean
  rows: ImportRowPreview[]
}

export interface UploadImportImagesResult {
  uploaded: number
  reused: number
  failed: Array<{ fingerprint: string; error: ImportRowError }>
  appliedToRows: number
  ignoredAssignments: number
  unknownAssignments: number
}

export interface ImportImageUploadEntry {
  fingerprint: string
  fileName: string
  compressedSha256: string
  assignments: Array<{ sheetIndex: number; rowIndex: number; columnIndex?: number }>
  file: File
}

export interface ImportRowCounts {
  pending: number
  create: number
  duplicate: number
  invalid: number
  created: number
  failed: number
  skipped: number
}

export interface ImportJobStatus {
  id: string
  status: string
  format: string
  revision: number
  sourceFileName: string | null
  totalRows: number
  processedRows: number
  createdCount: number
  updatedCount: number
  skippedCount: number
  errorCount: number
  syncEnabled: boolean
  createdAt: string
  expiresAt: string | null
  completedAt: string | null
  rowCounts: ImportRowCounts
}

export interface ImportSourceRowsResponse {
  total: number
  limit: number
  offset: number
  rows: Array<{ sheetIndex: number; rowIndex: number; cells: ImportCell[]; image: { status: 'UPLOADED' | 'FAILED'; imageUrl?: string } | null }>
}

export interface ImportRowsResponse {
  total: number
  limit: number
  offset: number
  statusCounts: ImportRowCounts
  rows: ImportRowPreview[]
}

export interface ImportRowsQuery {
  offset?: number
  limit?: number
  status?: ImportRowStatus
  sheetIndex?: number
}
