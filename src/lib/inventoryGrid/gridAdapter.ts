import { isValidQuantity, MAX_QUANTITY } from '../../lib/quantity.ts'
import type { UserRole } from '../../types/auth.ts'
import type {
  CreateInventoryGridProductBody,
  InventoryWorkbookChangesResponse,
  InventoryWorkbookFieldValue,
  InventoryWorkbookResponse,
  InventoryWorkbookRowChange,
  InventoryWorkbookSheetMetadata,
  InventoryWorkbookWritableField,
  InventoryGalleryRowState,
  UniverCellPrimitive,
} from '../../types/inventoryWorkbook.ts'

export type InventoryGridCellValue = InventoryWorkbookFieldValue

export type InventoryGridRow = {
  id: string
  kind: 'persisted' | 'draft'
  sheetId: string
  sheetName: string
  categoryId: string
  rowIndex: number
  displayRowNumber: number
  rowToken?: string
  baseUpdatedAt?: string
  draftOrder?: number
  gallery?: InventoryGalleryRowState
  error?: string
  [field: string]: unknown
}

export type InventoryGridPartition = {
  pinnedTopRows: InventoryGridRow[]
  bodyRows: InventoryGridRow[]
}

export type InventoryGridBaselineRow = {
  id: string
  sheetId: string
  sheetName: string
  categoryId: string
  rowIndex: number
  displayRowNumber: number
  rowToken: string
  baseUpdatedAt: string
  values: Partial<Record<InventoryWorkbookWritableField, InventoryGridCellValue>>
}

export type InventoryGridSession = {
  rows: InventoryGridRow[]
  baseline: Map<string, InventoryGridBaselineRow>
  sheets: InventoryWorkbookSheetMetadata[]
  writableColumnsBySheet: Map<string, Set<InventoryWorkbookWritableField>>
}

export type ValidationResult = { valid: true; value: InventoryGridCellValue } | { valid: false; message: string; value: InventoryGridCellValue }

const TEXT_FIELDS = new Set<InventoryWorkbookWritableField>([
  'sku', 'name', 'latinName', 'potSize', 'height', 'unitOfMeasure', 'shape', 'origin', 'colorType', 'variety',
  'grade', 'potType', 'supplierName', 'catalogVisibility', 'tags', 'brand', 'imageUrl',
])
const OPTIONAL_TEXT_FIELDS = new Set([...TEXT_FIELDS].filter((field) => !['sku', 'name'].includes(field)))
const NUMERIC_FIELDS = new Set<InventoryWorkbookWritableField>(['price', 'salePrice', 'costPrice', 'totalQuantity'])
const BOOLEAN_FIELDS = new Set<InventoryWorkbookWritableField>(['published', 'featured'])
const WRITABLE_FIELDS = new Set([...TEXT_FIELDS, ...NUMERIC_FIELDS, ...BOOLEAN_FIELDS])
const MAX_TEXT_LENGTH = 255
const MAX_SKU_LENGTH = 128
const DECIMAL_SCALES: Partial<Record<InventoryWorkbookWritableField, number>> = { price: 2, salePrice: 2, costPrice: 4, totalQuantity: 3 }

const isBlank = (value: unknown) => value === undefined || value === null || (typeof value === 'string' && value.trim() === '')

/** Store keepers maintain catalogue fields; prices and stock quantities stay with administrators. */
export const storeKeeperRestrictedInventoryFields = new Set<InventoryWorkbookWritableField>([
  'price',
  'salePrice',
  'costPrice',
  'totalQuantity',
])

export const rowKey = (sheetId: string, rowIndex: number) => `${sheetId}:${rowIndex}`

export const getSessionRowId = (sheetId: string, rowIndex: number) => `inventory:${sheetId}:${rowIndex}`

export const partitionInventoryGridRows = (rows: InventoryGridRow[], pinnedDraftIds?: ReadonlySet<string>): InventoryGridPartition => {
  const shouldPin = (row: InventoryGridRow) => row.kind === 'draft' && (pinnedDraftIds ? pinnedDraftIds.has(row.id) : true)
  const pinnedTopRows = rows
    .filter(shouldPin)
    .sort((left, right) => (right.draftOrder ?? right.rowIndex) - (left.draftOrder ?? left.rowIndex))
  return { pinnedTopRows, bodyRows: rows.filter((row) => !shouldPin(row)) }
}

export const normalizeInventoryFieldValue = (field: InventoryWorkbookWritableField | string, value: UniverCellPrimitive | unknown): InventoryGridCellValue => {
  if (field === 'sku' || field === 'name') return isBlank(value) ? '' : String(value).trim()
  if (OPTIONAL_TEXT_FIELDS.has(field as InventoryWorkbookWritableField)) return isBlank(value) ? null : String(value).trim()
  if (NUMERIC_FIELDS.has(field as InventoryWorkbookWritableField)) {
    if (isBlank(value)) return null
    const numberValue = typeof value === 'number' ? value : Number(value)
    return Number.isFinite(numberValue) ? numberValue : null
  }
  if (BOOLEAN_FIELDS.has(field as InventoryWorkbookWritableField)) {
    if (typeof value === 'boolean') return value
    if (typeof value === 'number') return value === 1
    if (typeof value === 'string') return ['true', '1', 'yes', 'y', 'on'].includes(value.trim().toLowerCase())
    return Boolean(value)
  }
  return value === undefined ? null : (value as InventoryGridCellValue)
}

const valuesEqual = (left: unknown, right: unknown) => left === right || (isBlank(left) && isBlank(right))

const getCellValue = (response: InventoryWorkbookResponse, sheetId: string, rowIndex: number, columnIndex: number) =>
  response.workbook.sheets[sheetId]?.cellData?.[rowIndex]?.[columnIndex]?.v

export const validateInventoryField = (field: InventoryWorkbookWritableField, rawValue: unknown): ValidationResult => {
  if (field === 'sku' || field === 'name') {
    const value = isBlank(rawValue) ? '' : String(rawValue).trim()
    if (!value) return { valid: false, message: `${field === 'sku' ? 'SKU' : 'Name'} is required.`, value }
    if (value.length > (field === 'sku' ? MAX_SKU_LENGTH : MAX_TEXT_LENGTH)) {
      return { valid: false, message: `${field === 'sku' ? 'SKU' : 'Name'} is too long.`, value }
    }
    return { valid: true, value }
  }

  if (OPTIONAL_TEXT_FIELDS.has(field)) {
    const value = isBlank(rawValue) ? null : String(rawValue).trim()
    if (field !== 'imageUrl' && typeof value === 'string' && value.length > MAX_TEXT_LENGTH) return { valid: false, message: `${field} is too long.`, value }
    if (field === 'imageUrl' && value !== null) {
      try {
        const url = new URL(value)
        if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('protocol')
      } catch {
        return { valid: false, message: 'Image URL must use HTTP or HTTPS.', value }
      }
    }
    if (field === 'catalogVisibility' && value !== null && value !== 'visible' && value !== 'hidden') {
      return { valid: false, message: 'Website visibility must be visible, hidden, or empty.', value }
    }
    return { valid: true, value }
  }

  if (NUMERIC_FIELDS.has(field)) {
    if (isBlank(rawValue)) {
      return field === 'totalQuantity' || field === 'price'
        ? { valid: false, message: field === 'price' ? 'Price is required.' : 'Total quantity is required.', value: null }
        : { valid: true, value: null }
    }
    const value = typeof rawValue === 'number' ? rawValue : Number(rawValue)
    const scale = DECIMAL_SCALES[field] ?? 0
    if (!Number.isFinite(value)) return { valid: false, message: `${field} must be a finite number.`, value: typeof rawValue === 'string' ? rawValue : null }
    if (value < 0) return { valid: false, message: `${field} cannot be negative.`, value }
    if (field === 'totalQuantity' && !isValidQuantity(value)) return { valid: false, message: `totalQuantity supports up to 3 decimal places and cannot exceed ${MAX_QUANTITY}.`, value }
    if (field !== 'totalQuantity' && Number(value.toFixed(scale)) !== value) return { valid: false, message: `${field} supports up to ${scale} decimal places.`, value }
    return { valid: true, value }
  }

  if (BOOLEAN_FIELDS.has(field)) {
    if (typeof rawValue === 'string') return { valid: true, value: ['true', '1', 'yes', 'y', 'on'].includes(rawValue.trim().toLowerCase()) }
    return { valid: true, value: Boolean(rawValue) }
  }
  return { valid: true, value: rawValue as InventoryGridCellValue }
}

export const buildInventoryGridSession = (response: InventoryWorkbookResponse, role?: UserRole | null): InventoryGridSession => {
  const rows: InventoryGridRow[] = []
  const baseline = new Map<string, InventoryGridBaselineRow>()
  const writableColumnsBySheet = new Map<string, Set<InventoryWorkbookWritableField>>()
  const restrictedFields = role === 'STORE_KEEPER' ? storeKeeperRestrictedInventoryFields : null

  const sheets = [...response.metadata.sheets]
    .sort((left, right) => response.workbook.sheetOrder.indexOf(left.sheetId) - response.workbook.sheetOrder.indexOf(right.sheetId))
    .map((sheetMetadata) => restrictedFields
      ? {
          ...sheetMetadata,
          columns: sheetMetadata.columns.map((column) => restrictedFields.has(column.key as InventoryWorkbookWritableField)
            ? { ...column, readOnly: true }
            : column),
        }
      : sheetMetadata)
  for (const sheetMetadata of sheets) {
    const writableColumns = new Set<InventoryWorkbookWritableField>()
    const updatedAtColumn = sheetMetadata.columns.find((column) => column.key === 'updatedAt')
    for (const column of sheetMetadata.columns) {
      if (!column.readOnly && isWritableField(column.key)) writableColumns.add(column.key)
    }
    writableColumnsBySheet.set(sheetMetadata.sheetId, writableColumns)

    for (const [rowIndexText, rowToken] of Object.entries(sheetMetadata.rowIdentities ?? {})) {
      const rowIndex = Number(rowIndexText)
      if (!Number.isInteger(rowIndex) || !rowToken) continue
      const id = getSessionRowId(sheetMetadata.sheetId, rowIndex)
      const values: InventoryGridBaselineRow['values'] = {}
      const row: InventoryGridRow = {
        id,
        kind: 'persisted',
        sheetId: sheetMetadata.sheetId,
        sheetName: response.workbook.sheets[sheetMetadata.sheetId]?.name ?? sheetMetadata.categoryName,
        categoryId: sheetMetadata.categoryId,
        rowIndex,
        displayRowNumber: rowIndex + 1,
        rowToken,
        baseUpdatedAt: String(updatedAtColumn ? getCellValue(response, sheetMetadata.sheetId, rowIndex, updatedAtColumn.columnIndex) ?? '' : ''),
      }
      const gallery = sheetMetadata.rowGalleries?.[String(rowIndex)]
      if (gallery) row.gallery = gallery
      for (const column of sheetMetadata.columns) {
        const field = column.key as InventoryWorkbookWritableField
        if (column.key === 'updatedAt' || !isWritableField(column.key)) continue
        const value = normalizeInventoryFieldValue(field, getCellValue(response, sheetMetadata.sheetId, rowIndex, column.columnIndex))
        values[field] = value
        row[field] = value
      }
      row.updatedAt = updatedAtColumn ? getCellValue(response, sheetMetadata.sheetId, rowIndex, updatedAtColumn.columnIndex) ?? null : null
      baseline.set(id, { ...row, values } as InventoryGridBaselineRow)
      rows.push(row)
    }
  }

  return { rows, baseline, sheets, writableColumnsBySheet }
}

const isWritableField = (field: string): field is InventoryWorkbookWritableField =>
  WRITABLE_FIELDS.has(field as InventoryWorkbookWritableField)

export const buildDirtyChanges = (rows: InventoryGridRow[], session: InventoryGridSession): InventoryWorkbookRowChange[] => {
  const changes: InventoryWorkbookRowChange[] = []
  for (const row of rows) {
    const base = session.baseline.get(row.id)
    if (!base || !row.rowToken || row.baseUpdatedAt === undefined) continue
    const fields: InventoryWorkbookRowChange['fields'] = {}
    for (const field of session.writableColumnsBySheet.get(row.sheetId) ?? []) {
      const oldValue = base.values[field]
      const newValue = normalizeInventoryFieldValue(field, row[field])
      if (!valuesEqual(oldValue, newValue)) fields[field] = { oldValue, newValue }
    }
    if (Object.keys(fields).length > 0) {
      changes.push({ sheetId: row.sheetId, sheetName: row.sheetName, categoryId: row.categoryId, rowIndex: row.rowIndex, displayRowNumber: row.displayRowNumber, rowToken: row.rowToken, baseUpdatedAt: row.baseUpdatedAt, fields })
    }
  }
  return changes
}

export const buildDraftBody = (row: InventoryGridRow, columns: InventoryWorkbookSheetMetadata['columns']): { body: Partial<CreateInventoryGridProductBody> } | { error: string } => {
  const body: Record<string, InventoryGridCellValue> = {}
  for (const column of columns) {
    if (column.readOnly || !isWritableField(column.key)) continue
    const result = validateInventoryField(column.key, row[column.key])
    if (!result.valid) return { error: result.message }
    if (result.value !== null && result.value !== '') body[column.key] = result.value
  }
  if (typeof body.sku !== 'string' || !body.sku) return { error: 'SKU is required.' }
  if (typeof body.name !== 'string' || !body.name) return { error: 'Name is required.' }
  return { body: body as Partial<CreateInventoryGridProductBody> }
}

export const reconcileSaveResponse = (
  session: InventoryGridSession,
  submittedChanges: InventoryWorkbookRowChange[],
  response: InventoryWorkbookChangesResponse,
): { session: InventoryGridSession; acknowledgedIds: Set<string>; failedIds: Set<string> } => {
  const submittedByKey = new Map(submittedChanges.map((change) => [rowKey(change.sheetId, change.rowIndex), change]))
  const acknowledgedIds = new Set<string>()
  const failedIds = new Set<string>()
  const baseline = new Map(session.baseline)
  for (const result of response.rows) {
    const id = getSessionRowId(result.sheetId, result.rowIndex)
    const submitted = submittedByKey.get(rowKey(result.sheetId, result.rowIndex))
    if (!submitted) continue
    if (result.status === 'changed' || result.status === 'skipped') {
      const previous = baseline.get(id)
      if (!previous) continue
      const values = { ...previous.values }
      for (const [field, patch] of Object.entries(submitted.fields)) values[field as InventoryWorkbookWritableField] = patch.newValue
      if ('imageUrl' in values && result.imageUrl !== undefined) values.imageUrl = result.imageUrl
      baseline.set(id, {
        ...previous,
        values,
        rowToken: result.refreshedRowToken ?? previous.rowToken,
        baseUpdatedAt: result.refreshedUpdatedAt ?? previous.baseUpdatedAt,
      })
      acknowledgedIds.add(id)
    } else {
      failedIds.add(id)
    }
  }
  return { session: { ...session, baseline }, acknowledgedIds, failedIds }
}

type HistoryEntry = { rowId: string; field: InventoryWorkbookWritableField; before: InventoryGridCellValue; after: InventoryGridCellValue }
export type InventoryGridHistory = { undo: HistoryEntry[]; redo: HistoryEntry[] }

export const createInventoryGridHistory = (): InventoryGridHistory => ({ undo: [], redo: [] })
export const recordInventoryGridEdit = (history: InventoryGridHistory, entry: HistoryEntry) => {
  if (valuesEqual(entry.before, entry.after)) return history
  return { undo: [...history.undo, entry].slice(-100), redo: [] }
}
export const undoInventoryGridEdit = (history: InventoryGridHistory) => {
  const entry = history.undo.at(-1)
  return entry ? { history: { undo: history.undo.slice(0, -1), redo: [...history.redo, entry] }, entry } : { history, entry: undefined }
}
export const redoInventoryGridEdit = (history: InventoryGridHistory) => {
  const entry = history.redo.at(-1)
  return entry ? { history: { undo: [...history.undo, entry], redo: history.redo.slice(0, -1) }, entry } : { history, entry: undefined }
}

