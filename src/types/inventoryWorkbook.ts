export type UniverCellPrimitive = string | number | boolean | null

export interface UniverCellData {
  v?: UniverCellPrimitive
  s?: string
  t?: number
  f?: string
  si?: string
  [key: string]: unknown
}

export interface UniverDimensionData {
  h?: number
  w?: number
  hd?: number
  [key: string]: unknown
}

export interface UniverWorksheetSnapshot {
  id: string
  name: string
  hidden?: number
  freeze?: {
    xSplit?: number
    ySplit?: number
    startRow?: number
    startColumn?: number
    [key: string]: unknown
  }
  rowCount: number
  columnCount: number
  defaultColumnWidth?: number
  defaultRowHeight?: number
  mergeData?: unknown[]
  cellData: Record<string, Record<string, UniverCellData>>
  rowData?: Record<string, UniverDimensionData>
  columnData?: Record<string, UniverDimensionData>
  rowHeader?: { width?: number; [key: string]: unknown }
  columnHeader?: { height?: number; [key: string]: unknown }
  showGridlines?: number
  rightToLeft?: number
  [key: string]: unknown
}

export interface UniverWorkbookSnapshot {
  id: string
  name: string
  appVersion: string
  locale: string
  styles: Record<string, unknown>
  sheetOrder: string[]
  sheets: Record<string, UniverWorksheetSnapshot>
  resources?: Array<Record<string, unknown>>
  [key: string]: unknown
}

export type InventoryWorkbookColumnType = 'text' | 'numeric' | 'checkbox' | 'calendar'

export interface InventoryWorkbookColumnMetadata {
  key: string
  title: string
  type: InventoryWorkbookColumnType
  width: number
  readOnly: boolean
  required?: boolean
  productField?: string
  alwaysVisible?: boolean
  minimumRole?: import('@/types/auth').UserRole
  columnIndex: number
}

export interface InventoryWorkbookCategoryMetadata {
  id: string
  name: string
  parentId: string | null
}

export interface InventoryWorkbookSheetMetadata {
  sheetId: string
  categoryId: string
  categoryName: string
  headerRowIndex: number
  firstDataRowIndex: number
  productIdColumnIndex: number
  columns: InventoryWorkbookColumnMetadata[]
  rowIdentities?: Record<string, string>
  rowGalleries?: Record<string, InventoryGalleryRowState>
}

export type InventoryGallerySyncStatus = 'NOT_REQUIRED' | 'PENDING' | 'SYNCED' | 'FAILED' | 'BLOCKED'
export type InventoryGalleryHydrationStatus = 'UNKNOWN' | 'COMPLETE' | 'PARTIAL'

export interface InventoryGalleryImage {
  key: string
  url: string
  altText: string | null
  attachmentId: number | null
  siteUrl: string | null
}

export interface InventoryGalleryRowState {
  productId: string
  revision: number
  syncStatus: InventoryGallerySyncStatus
  syncError: string | null
  hydrationStatus: InventoryGalleryHydrationStatus
  images: InventoryGalleryImage[]
}

export interface InventoryWorkbookMetadata {
  scope: 'category' | 'workbook'
  generatedAt: string
  category?: InventoryWorkbookCategoryMetadata
  sheets: InventoryWorkbookSheetMetadata[]
}

export interface InventoryWorkbookResponse {
  workbook: UniverWorkbookSnapshot
  metadata: InventoryWorkbookMetadata
}

export interface InventoryWorkbookImageUploadPayload {
  rowToken: string
  image: File
}

export interface ArchiveInventoryWorkbookRowPayload {
  rowToken: string
}

export interface InventoryWorkbookImageUploadResult {
  attachmentId: number
  imageUrl: string
}

export interface CreateInventoryGridProductBody {
  sku: string
  name: string
  price?: number
  totalQuantity?: number
  latinName?: string | null
  potSize?: string | null
  height?: string | null
  unitOfMeasure?: string | null
  shape?: string | null
  origin?: string | null
  colorType?: string | null
  variety?: string | null
  grade?: string | null
  potType?: string | null
  supplierName?: string | null
  salePrice?: number | null
  costPrice?: number | null
  imageUrl?: string | null
  published?: boolean
  featured?: boolean
  catalogVisibility?: string | null
  tags?: string | null
  brand?: string | null
  imageUploadPending?: boolean
  stagedUploadIds?: string[]
  clientMutationId?: string
}

export interface CreateInventoryGridProductPayload {
  category: string
  body: CreateInventoryGridProductBody
}

export interface InventoryGridProductResult {
  id: string
  sku: string
  name: string
  imageUrl: string | null
  published: boolean
}

export interface UploadInventoryGridProductImagePayload {
  category: string
  id: string
  image: File
}

export interface UploadStagedInventoryImageProgress {
  loaded: number
  total?: number
  progress?: number
}

export interface UploadStagedInventoryImagePayload {
  image: File
  onProgress?: (progress: UploadStagedInventoryImageProgress) => void
}

export interface StagedInventoryImageUploadResult {
  uploadId: string
  attachmentId: number
  imageUrl: string
}

export interface GalleryImageUploadResponse {
  upload: {
    uploadId: string
    attachmentId: number
    imageUrl: string
    width: number
    height: number
  }
  linked: boolean
  productId?: string
  rowToken?: string
  updatedAt?: string
  gallery?: InventoryGalleryRowState
  error?: { code: string; message: string }
}

export interface GalleryMutationResponse {
  productId: string
  rowToken: string
  updatedAt: string
  changed: boolean
  gallery: InventoryGalleryRowState
}

export type GalleryMutationPayload =
  | { action: 'APPEND'; uploadIds: string[] }
  | { action: 'REORDER'; keys: string[] }
  | { action: 'REMOVE'; key: string }
  | { action: 'CLEAR' }

export interface GalleryUploadPayload {
  clientOperationId: string
  image: File
  rowToken?: string
  expectedRevision?: number
  onProgress?: (progress: UploadStagedInventoryImageProgress) => void
}

export interface GalleryMutationRequest {
  rowToken: string
  expectedRevision: number
  mutation: GalleryMutationPayload
}

export interface GalleryLinkPayload {
  rowToken: string
  expectedRevision: number
  uploadIds: string[]
}

export interface SaveInventoryWorkbookRequest {
  workbook: UniverWorkbookSnapshot
  metadata: InventoryWorkbookMetadata
}

export type InventoryWorkbookFieldValue = string | number | boolean | null

export type InventoryWorkbookWritableField =
  | 'sku'
  | 'name'
  | 'price'
  | 'totalQuantity'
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
  | 'salePrice'
  | 'imageUrl'
  | 'published'
  | 'featured'
  | 'catalogVisibility'
  | 'tags'
  | 'brand'
  | 'costPrice'

export interface InventoryWorkbookFieldPatch {
  oldValue?: InventoryWorkbookFieldValue
  newValue: InventoryWorkbookFieldValue
}

export interface InventoryWorkbookRowChange {
  sheetId: string
  sheetName?: string
  categoryId: string
  rowIndex: number
  displayRowNumber?: number
  rowToken: string
  baseUpdatedAt: string
  fields: Partial<Record<InventoryWorkbookWritableField, InventoryWorkbookFieldPatch>>
}

export interface SaveInventoryWorkbookChangesRequest {
  workbookId: string
  workbookGeneratedAt: string
  clientMutationId: string
  saveMode: 'manual' | 'autosave'
  changes: InventoryWorkbookRowChange[]
}

export type InventoryWorkbookSaveRowStatus = 'changed' | 'skipped' | 'failed' | 'conflict'
export type InventoryWorkbookWordPressSyncStatus = 'disabled' | 'created' | 'updated' | 'failed'

export interface InventoryWorkbookWordPressSyncResult {
  auditId?: string
  status: InventoryWorkbookWordPressSyncStatus
  message?: string
}

export interface InventoryWorkbookFieldChange {
  from: InventoryWorkbookFieldValue
  to: InventoryWorkbookFieldValue
}

export interface InventoryWorkbookSaveRowResult {
  sheetId: string
  sheetName: string
  rowIndex: number
  displayRowNumber: number
  sku?: string
  status: InventoryWorkbookSaveRowStatus
  changedFields?: string[]
  fieldChanges?: Record<string, InventoryWorkbookFieldChange>
  wordPressSync?: InventoryWorkbookWordPressSyncResult
  refreshedRowToken?: string
  refreshedUpdatedAt?: string
  gallery?: InventoryGalleryRowState
  imageUrl?: string | null
  message?: string
  code?: string
}

export interface InventoryWorkbookSaveSummary {
  processedRows: number
  changedRows: number
  skippedRows: number
  failedRows: number
  conflictedRows: number
}

export interface InventoryWorkbookSaveResponse {
  savedAt: string
  summary: InventoryWorkbookSaveSummary
  rows: InventoryWorkbookSaveRowResult[]
}

export interface InventoryWorkbookChangesResponse extends InventoryWorkbookSaveResponse {
  clientMutationId: string
}
