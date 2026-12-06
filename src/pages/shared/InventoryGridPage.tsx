import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core'
import { useQueryClient } from '@tanstack/react-query'
import enUS from '@univerjs/preset-sheets-core/locales/en-US'
import { createUniver, LocaleType } from '@univerjs/presets'
import type { IWorkbookData } from '@univerjs/presets'
import { AlertCircle, CheckCircle2, Columns3, Maximize2, Minimize2, RefreshCw, Save, Trash2, Upload } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import '@univerjs/preset-sheets-core/lib/index.css'
import './inventoryGrid.css'

import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { ImageUrlEditorDialog, type ImageUrlEditorTarget, type InventoryImageEditorTarget } from '@/components/shared/inventory/ImageUrlEditorDialog'
import { DialogFormActions } from '@/components/shared/DialogFormActions'
import { FormField } from '@/components/shared/FormField'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { getInventoryWorkbook } from '@/api/inventoryWorkbook.api'
import {
  useArchiveInventoryWorkbookRow,
  useCreateInventoryGridCategory,
  useCreateInventoryGridProduct,
  useInventoryWorkbook,
  inventoryWorkbookQueryKeys,
  useSaveInventoryWorkbookChanges,
  useUploadStagedInventoryImage,
  useUploadInventoryWorkbookImage,
} from '@/hooks/useInventoryWorkbook'
import { getErrorMessage } from '@/lib/errors'
import { isValidQuantity } from '@/lib/quantity'
import { getWorkbookRefreshMode } from '@/lib/inventoryGrid/refreshPolicy'
import { useRuntimeSettings, useUpdateSettings } from '@/hooks/useSettings'
import { getRuntimePreferences } from '@/lib/runtimePreferences'
import {
  drawInventoryDateTime,
  getDateTimeCellKey,
  getUpdatedAtCells,
} from '@/lib/inventoryGrid/dateTimeCells'
import {
  drawDraftImageAdd,
  drawImagePreview,
  getImagePreviewCellKey,
  getImagePreviewCells,
  ImagePreviewCache,
  type ImagePreviewCell,
} from '@/lib/inventoryGrid/imagePreviews'
import {
  drawPublishedToggle,
  getPublishedToggleCellKey,
  getPublishedToggleCells,
  isPublishedToggleEnabled,
} from '@/lib/inventoryGrid/publishedToggle'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import type {
  CreateInventoryGridProductBody,
  InventoryWorkbookChangesResponse,
  InventoryWorkbookFieldValue,
  InventoryWorkbookResponse,
  InventoryWorkbookRowChange,
  InventoryWorkbookSaveResponse,
  InventoryWorkbookSheetMetadata,
  InventoryWorkbookWritableField,
  UniverCellPrimitive,
  UniverWorkbookSnapshot,
} from '@/types/inventoryWorkbook'
import type { InventoryWorkbookOptionalColumnKey } from '@/types/settings'

const AUTOSAVE_DEBOUNCE_MS = 2_000
const ARCHIVE_TOOLBAR_COMMAND_ID = 'verde.inventory.archive-product'

const writableFieldKeys = new Set<InventoryWorkbookWritableField>([
  'sku', 'name', 'price', 'totalQuantity', 'latinName', 'potSize', 'height', 'unitOfMeasure', 'shape', 'origin', 'colorType',
  'variety', 'grade', 'potType', 'supplierName', 'salePrice', 'imageUrl', 'published', 'featured', 'catalogVisibility', 'tags', 'brand', 'costPrice',
])

const workbookColumnOptions: Array<{ key: InventoryWorkbookOptionalColumnKey; label: string }> = [
  { key: 'latinName', label: 'Latin name' }, { key: 'potSize', label: 'Pot size' }, { key: 'height', label: 'Height' },
  { key: 'unitOfMeasure', label: 'UOM' }, { key: 'shape', label: 'Shape' }, { key: 'origin', label: 'Origin' },
  { key: 'colorType', label: 'Color' }, { key: 'variety', label: 'Variety' }, { key: 'grade', label: 'Grade' },
  { key: 'potType', label: 'Pot type' }, { key: 'supplierName', label: 'Supplier' }, { key: 'salePrice', label: 'Sale price' },
  { key: 'imageUrl', label: 'Image' }, { key: 'published', label: 'Published' }, { key: 'featured', label: 'Featured' },
  { key: 'catalogVisibility', label: 'Website visibility' }, { key: 'tags', label: 'Tags' }, { key: 'brand', label: 'Brand' },
  { key: 'costPrice', label: 'Cost price (admin only)' },
]

function InventoryGridLoadingState() {
  return (
    <div className="flex min-h-[360px] items-center justify-center rounded-xl border border-border bg-surface">
      <div className="flex items-center gap-3 text-sm text-text-secondary">
        <RefreshCw className="size-4 animate-spin text-verde-600" />
        Loading inventory workbook...
      </div>
    </div>
  )
}

function InventoryGridErrorState({ error, onRetry, isRetrying }: { error: unknown; onRetry: () => void; isRetrying: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-6">
      <div className="flex max-w-2xl items-start gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600">
          <AlertCircle className="size-4" />
        </div>
        <div className="min-w-0 space-y-3">
          <div>
            <h2 className="text-base font-semibold text-text-primary">Unable to load inventory workbook</h2>
            <p className="mt-1 text-sm text-text-secondary">{getErrorMessage(error, { context: 'load' })}</p>
          </div>
          <Button type="button" variant="secondary" disabled={isRetrying} onClick={onRetry}>
            <RefreshCw className={cn('size-4', isRetrying && 'animate-spin')} />
            Retry
          </Button>
        </div>
      </div>
    </div>
  )
}

type UniverInstances = ReturnType<typeof createUniver>
type SaveableWorkbook = { save: () => IWorkbookData | Promise<IWorkbookData> }
type UniverDisposable = { dispose: () => void }
type UniverAPIWithEvents = UniverInstances['univerAPI'] & {
  Event?: {
    SheetValueChanged?: unknown
    CellClicked?: unknown
    BeforeSheetEditStart?: unknown
  }
  addEvent?: (event: unknown, handler: (params: unknown) => void) => UniverDisposable
}

type SheetValueChangedEvent = {
  effectedRanges?: Array<{ getSheetId: () => string; getRow: () => number; getLastRow: () => number; getColumn: () => number; getLastColumn: () => number }>
}
type WorksheetCellEvent = {
  row: number
  column: number
  worksheet: { getSheetId: () => string; getRange: (row: number, column: number) => { getValue: () => unknown; setValue: (value: unknown) => void } }
}

type CellClickedEvent = WorksheetCellEvent
type BeforeSheetEditStartEvent = WorksheetCellEvent & { cancel?: boolean }

type DirtyRows = Map<string, InventoryWorkbookRowChange>

type StagedImageUpload = {
  target: ImageUrlEditorTarget
  image: File
  previewUrl: string
}

type ArchiveTarget = {
  rowToken: string
  sheetName: string
  rowIndex: number
}

type DraftInventoryRowStatus = 'editing' | 'creating' | 'created' | 'failed'

type DraftInventoryRow = {
  sheetId: string
  sheetName: string
  categoryId: string
  rowIndex: number
  status: DraftInventoryRowStatus
  error?: string
}

type DraftSaveResult = {
  key: string
  label: string
  status: 'created' | 'failed'
  message?: string
}

type BaselineRow = {
  sheetId: string
  sheetName: string
  categoryId: string
  rowIndex: number
  displayRowNumber: number
  rowToken: string
  baseUpdatedAt: string
  values: Partial<Record<InventoryWorkbookWritableField, InventoryWorkbookFieldValue>>
}

type WorkbookBaseline = {
  rows: Map<string, BaselineRow>
  writableColumnsBySheet: Map<string, Map<number, InventoryWorkbookWritableField>>
  updatedAtColumnBySheet: Map<string, number>
}

const formatWorkbookField = (field: string) => field.replace(/([A-Z])/g, ' $1').toLowerCase()

const formatWorkbookValue = (value: InventoryWorkbookFieldValue) => value === null ? '(empty)' : String(value)

const showWorkbookSaveToast = (result: InventoryWorkbookChangesResponse) => {
  const changedRows = result.rows.filter((row) => row.status === 'changed')
  if (changedRows.length === 0) return

  const hasWordPressFailure = changedRows.some((row) => row.wordPressSync?.status === 'failed')
  const details = changedRows.map((row) => {
    const changes = Object.entries(row.fieldChanges ?? {})
      .map(([field, change]) => `${formatWorkbookField(field)}: ${formatWorkbookValue(change.from)} → ${formatWorkbookValue(change.to)}`)
      .join(', ')
    const wordPressStatus = row.wordPressSync
      ? `WordPress ${row.wordPressSync.status}`
      : 'Local save only'
    return `${row.sheetName} row ${row.displayRowNumber}${row.sku ? ` (${row.sku})` : ''}: ${changes}; ${wordPressStatus}`
  }).join('\n')

  toast[hasWordPressFailure ? 'warning' : 'success'](
    hasWordPressFailure ? 'Saved locally; WordPress needs attention' : 'Workbook saved',
    { description: details },
  )
}

function InventoryGridSaveSummary({ result }: { result: InventoryWorkbookSaveResponse }) {
  const problemRows = result.rows.filter((row) => row.status === 'failed' || row.status === 'conflict' || row.wordPressSync?.status === 'failed').slice(0, 10)

  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="flex items-start gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-green-50 text-green-700">
          <CheckCircle2 className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-text-primary">Workbook save complete</h2>
          <p className="mt-1 text-sm text-text-secondary">
            {result.summary.changedRows} changed · {result.summary.skippedRows} unchanged · {result.summary.failedRows} failed ·{' '}
            {result.summary.conflictedRows} conflicts
          </p>

          {problemRows.length > 0 ? (
            <div className="mt-3 rounded-lg border border-border bg-background p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-text-secondary">Rows needing attention</p>
              <ul className="mt-2 space-y-1 text-sm text-text-secondary">
                {problemRows.map((row) => (
                  <li key={`${row.sheetId}-${row.rowIndex}-${row.code}`}>
                    {row.sheetName} row {row.displayRowNumber}
                    {row.sku ? ` (${row.sku})` : ''}: {row.message ?? row.code ?? row.status}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function InventoryGridSaveError({ error }: { error: unknown }) {
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
      <div className="flex items-start gap-2">
        <AlertCircle className="mt-0.5 size-4 shrink-0" />
        <div>
          <p className="font-semibold">Unable to save workbook</p>
          <p className="mt-1">{getErrorMessage(error, { context: 'update' })}</p>
        </div>
      </div>
    </div>
  )
}

const rowKey = (sheetId: string, rowIndex: number) => `${sheetId}:${rowIndex}`

const isBlank = (value: unknown) => value === undefined || value === null || (typeof value === 'string' && value.trim() === '')

const normalizeWorkbookCellValue = (key: string, value: UniverCellPrimitive | undefined): InventoryWorkbookFieldValue => {
  if (['sku', 'name'].includes(key)) {
    return isBlank(value) ? '' : String(value).trim()
  }

  if (['latinName', 'potSize', 'height', 'unitOfMeasure', 'shape', 'origin', 'colorType', 'variety', 'grade', 'potType', 'supplierName', 'catalogVisibility', 'tags', 'brand', 'imageUrl'].includes(key)) {
    return isBlank(value) ? null : String(value).trim()
  }

  if (['price', 'salePrice', 'costPrice'].includes(key)) {
    return isBlank(value) ? Number.NaN : Number(value)
  }

  if (key === 'totalQuantity') {
    return isBlank(value) ? Number.NaN : Number(value)
  }

  if (key === 'published' || key === 'featured') {
    if (typeof value === 'boolean') return value
    if (typeof value === 'number') return value === 1
    if (typeof value === 'string') return ['true', '1', 'yes', 'y', 'on'].includes(value.trim().toLowerCase())
    return Boolean(value)
  }

  return value ?? null
}

const isSameCellValue = (left: InventoryWorkbookFieldValue | undefined, right: InventoryWorkbookFieldValue | undefined) => {
  if (typeof left === 'number' && Number.isNaN(left) && typeof right === 'number' && Number.isNaN(right)) {
    return true
  }

  return left === right
}

const getCellValue = (workbook: UniverWorkbookSnapshot, sheetId: string, rowIndex: number, columnIndex: number) =>
  workbook.sheets[sheetId]?.cellData?.[rowIndex]?.[columnIndex]?.v

const buildWorkbookBaseline = (workbookData?: InventoryWorkbookResponse): WorkbookBaseline => {
  const baseline: WorkbookBaseline = {
    rows: new Map(),
    writableColumnsBySheet: new Map(),
    updatedAtColumnBySheet: new Map(),
  }

  if (!workbookData) {
    return baseline
  }

  for (const sheetMetadata of workbookData.metadata.sheets) {
    const sheet = workbookData.workbook.sheets[sheetMetadata.sheetId]
    if (!sheet) {
      continue
    }

    const writableColumns = new Map<number, InventoryWorkbookWritableField>()
    const updatedAtColumn = sheetMetadata.columns.find((column) => column.key === 'updatedAt')?.columnIndex

    for (const column of sheetMetadata.columns) {
      if (!column.readOnly && writableFieldKeys.has(column.key as InventoryWorkbookWritableField)) {
        writableColumns.set(column.columnIndex, column.key as InventoryWorkbookWritableField)
      }
    }

    baseline.writableColumnsBySheet.set(sheetMetadata.sheetId, writableColumns)
    if (updatedAtColumn !== undefined) {
      baseline.updatedAtColumnBySheet.set(sheetMetadata.sheetId, updatedAtColumn)
    }

    for (const [rowIndexText, token] of Object.entries(sheetMetadata.rowIdentities ?? {})) {
      const rowIndex = Number(rowIndexText)
      if (!Number.isInteger(rowIndex)) {
        continue
      }

      const values: BaselineRow['values'] = {}
      for (const [columnIndex, field] of writableColumns.entries()) {
        values[field] = normalizeWorkbookCellValue(field, getCellValue(workbookData.workbook, sheetMetadata.sheetId, rowIndex, columnIndex))
      }

      const updatedAtValue = updatedAtColumn === undefined ? '' : getCellValue(workbookData.workbook, sheetMetadata.sheetId, rowIndex, updatedAtColumn)

      baseline.rows.set(rowKey(sheetMetadata.sheetId, rowIndex), {
        sheetId: sheetMetadata.sheetId,
        sheetName: sheet.name || sheetMetadata.categoryName,
        categoryId: sheetMetadata.categoryId,
        rowIndex,
        displayRowNumber: rowIndex + 1,
        rowToken: token,
        baseUpdatedAt: typeof updatedAtValue === 'string' ? updatedAtValue : String(updatedAtValue ?? ''),
        values,
      })
    }
  }

  return baseline
}

const buildDraftProductBody = (
  workbook: UniverWorkbookSnapshot,
  draft: DraftInventoryRow,
  sheet: InventoryWorkbookSheetMetadata,
): { body: CreateInventoryGridProductBody } | { error: string } => {
  const valueFor = (field: InventoryWorkbookWritableField) => {
    const column = sheet.columns.find((candidate) => candidate.key === field)
    return column ? normalizeWorkbookCellValue(field, getCellValue(workbook, draft.sheetId, draft.rowIndex, column.columnIndex)) : undefined
  }
  const sku = valueFor('sku')
  const name = valueFor('name')
  const price = valueFor('price')
  const totalQuantity = valueFor('totalQuantity')
  const imageUrl = valueFor('imageUrl')
  const optionalValues = Object.fromEntries(
    sheet.columns
      .filter((column) => column.key !== 'sku' && column.key !== 'name' && column.key !== 'price' && column.key !== 'totalQuantity' && column.key !== 'updatedAt')
      .map((column) => [column.key, valueFor(column.key as InventoryWorkbookWritableField)])
      .filter(([, value]) => value !== undefined && value !== null && value !== ''),
  ) as Partial<CreateInventoryGridProductBody>

  if (typeof sku !== 'string' || !sku) return { error: 'SKU is required.' }
  if (typeof name !== 'string' || !name) return { error: 'Name is required.' }
  if (typeof price === 'number' && (!Number.isFinite(price) || price < 0)) return { error: 'Price must be a non-negative number.' }
  if (typeof totalQuantity === 'number' && !isValidQuantity(totalQuantity)) {
    return { error: 'Total quantity must be a non-negative number with up to 3 decimal places.' }
  }

  return {
    body: {
      ...optionalValues,
      sku,
      name,
      ...(typeof price === 'number' ? { price } : {}),
      ...(typeof totalQuantity === 'number' ? { totalQuantity } : {}),
      ...(typeof imageUrl === 'string' ? { imageUrl } : {}),
    },
  }
}

const buildDirtyRowsFromWorkbook = (workbook: UniverWorkbookSnapshot, baseline: WorkbookBaseline): DirtyRows => {
  const dirtyRows: DirtyRows = new Map()

  for (const baseRow of baseline.rows.values()) {
    const writableColumns = baseline.writableColumnsBySheet.get(baseRow.sheetId)
    if (!writableColumns) {
      continue
    }

    const fields: InventoryWorkbookRowChange['fields'] = {}
    for (const [columnIndex, field] of writableColumns.entries()) {
      const oldValue = baseRow.values[field]
      const newValue = normalizeWorkbookCellValue(field, getCellValue(workbook, baseRow.sheetId, baseRow.rowIndex, columnIndex))

      if (!isSameCellValue(oldValue, newValue)) {
        fields[field] = { oldValue, newValue }
      }
    }

    if (Object.keys(fields).length > 0) {
      dirtyRows.set(rowKey(baseRow.sheetId, baseRow.rowIndex), {
        sheetId: baseRow.sheetId,
        sheetName: baseRow.sheetName,
        categoryId: baseRow.categoryId,
        rowIndex: baseRow.rowIndex,
        displayRowNumber: baseRow.displayRowNumber,
        rowToken: baseRow.rowToken,
        baseUpdatedAt: baseRow.baseUpdatedAt,
        fields,
      })
    }
  }

  return dirtyRows
}

export function InventoryGridPage() {
  const runtime = useRuntimeSettings()
  const autosaveEnabled = runtime.data?.general.inventoryAutosave === true
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const inventoryGridCardRef = useRef<HTMLDivElement>(null)
  const univerContainerRef = useRef<HTMLDivElement>(null)
  const univerAPIRef = useRef<UniverInstances['univerAPI'] | null>(null)
  const activeWorkbookRef = useRef<SaveableWorkbook | null>(null)
  const runtimeWorkbookRef = useRef<IWorkbookData | null>(null)
  const workbookSourceRef = useRef<UniverWorkbookSnapshot | undefined>(undefined)
  const fullscreenStateRef = useRef(false)
  const tokenOverridesRef = useRef<Map<string, { rowToken: string; baseUpdatedAt: string }>>(new Map())
  const imagePreviewCellsRef = useRef<Map<string, ImagePreviewCell>>(new Map())
  const publishedToggleCellsRef = useRef<Set<string>>(new Set())
  const updatedAtCellsRef = useRef<Set<string>>(new Set())
  const imagePreviewUrlsRef = useRef<Map<string, string>>(new Map())
  const stagedImageUploadsRef = useRef<Map<string, StagedImageUpload>>(new Map())
  const stagedImagePreviewUrlsRef = useRef<Map<string, string>>(new Map())
  const draftRowsRef = useRef<Map<string, DraftInventoryRow>>(new Map())
  const draftImageCellsRef = useRef<Set<string>>(new Set())
  const imagePreviewCacheRef = useRef(new ImagePreviewCache())
  const toolbarActionsRef = useRef<{ refresh: () => void; save: () => void; archive: () => void; canArchive: () => boolean; addProduct: () => void; createCategory: () => void }>({
    refresh: () => undefined,
    save: () => undefined,
    archive: () => undefined,
    canArchive: () => false,
    addProduct: () => undefined,
    createCategory: () => undefined,
  })
  const refreshArchiveToolbarRef = useRef<() => void>(() => undefined)
  const saveInFlightRef = useRef(false)
  const manualSaveInFlightRef = useRef(false)
  const refreshInFlightRef = useRef(false)
  const autoRefreshAttemptedRef = useRef(false)
  const runtimeVersionRef = useRef<number | undefined>(undefined)
  const inventoryWorkbookQuery = useInventoryWorkbook()
  const saveWorkbookChangesMutation = useSaveInventoryWorkbookChanges()
  const archiveInventoryWorkbookRowMutation = useArchiveInventoryWorkbookRow()
  const createInventoryGridProductMutation = useCreateInventoryGridProduct()
  const uploadStagedInventoryImageMutation = useUploadStagedInventoryImage()
  const createInventoryGridCategoryMutation = useCreateInventoryGridCategory()
  const uploadInventoryWorkbookImageMutation = useUploadInventoryWorkbookImage()
  const updateSettingsMutation = useUpdateSettings()
  const currentUserRole = useAuthStore((state) => state.role)
  const [dirtyRows, setDirtyRows] = useState<DirtyRows>(() => new Map())
  const [saveResult, setSaveResult] = useState<InventoryWorkbookChangesResponse | null>(null)
  const [hasConflict, setHasConflict] = useState(false)
  const [imageUrlEditorTarget, setImageUrlEditorTarget] = useState<InventoryImageEditorTarget | null>(null)
  const [draftRowCount, setDraftRowCount] = useState(0)
  const [draftSaveResults, setDraftSaveResults] = useState<DraftSaveResult[]>([])
  const [archiveTarget, setArchiveTarget] = useState<ArchiveTarget | null>(null)
  const [isCreateCategoryOpen, setIsCreateCategoryOpen] = useState(false)
  const [isColumnPickerOpen, setIsColumnPickerOpen] = useState(false)
  const [selectedWorkbookColumns, setSelectedWorkbookColumns] = useState<InventoryWorkbookOptionalColumnKey[]>([])
  const [newCategoryName, setNewCategoryName] = useState('')
  const [newCategoryDescription, setNewCategoryDescription] = useState('')
  const [stagedImageUploadCount, setStagedImageUploadCount] = useState(0)
  const [isSavingStagedImages, setIsSavingStagedImages] = useState(false)
  const [stagedImageUploadError, setStagedImageUploadError] = useState<unknown>(null)
  const [isInventoryGridFullscreen, setIsInventoryGridFullscreen] = useState(false)
  const [needsWorkbookRefresh, setNeedsWorkbookRefresh] = useState(false)
  const [manualSaveLocked, setManualSaveLocked] = useState(false)
  const [refreshConfirmOpen, setRefreshConfirmOpen] = useState(false)
  const [refreshError, setRefreshError] = useState<string | null>(null)
  const [fullscreenError, setFullscreenError] = useState<string | null>(null)
  const workbookData = inventoryWorkbookQuery.data
  const workbook = workbookData?.workbook
  const workbookName = workbook?.name ?? 'Verde Inventory'
  const sheetCount = workbook?.sheetOrder.length ?? 0
  const productCount = workbookData?.metadata.sheets.reduce((total, sheet) => {
    const worksheet = workbook?.sheets[sheet.sheetId]
    const rowCount = worksheet ? Object.keys(worksheet.cellData).length - 1 : 0

    return total + Math.max(rowCount, 0)
  }, 0)
  const workbookBaseline = useMemo(() => buildWorkbookBaseline(workbookData), [workbookData])
  const dirtyRowCount = dirtyRows.size
  const dirtyCellCount = [...dirtyRows.values()].reduce((total, row) => total + Object.keys(row.fields).length, 0)
  const hasClientWork = dirtyCellCount > 0 || stagedImageUploadCount > 0 || draftRowCount > 0

  useEffect(() => {
    const stagedUploads = stagedImageUploadsRef.current
    const stagedPreviewUrls = stagedImagePreviewUrlsRef.current
    const draftRows = draftRowsRef.current
    const draftImageCells = draftImageCellsRef.current

    return () => {
      for (const { previewUrl } of stagedUploads.values()) {
        URL.revokeObjectURL(previewUrl)
      }
      stagedUploads.clear()
      stagedPreviewUrls.clear()
      draftRows.clear()
      draftImageCells.clear()
    }
  }, [])

  const registerDraftRow = useCallback((sheet: InventoryWorkbookSheetMetadata, rowIndex: number) => {
    const key = rowKey(sheet.sheetId, rowIndex)
    if (draftRowsRef.current.has(key)) return

    const imageColumn = sheet.columns.find((column) => column.key === 'imageUrl')
    const publishedColumn = sheet.columns.find((column) => column.key === 'published')
    draftRowsRef.current.set(key, {
      sheetId: sheet.sheetId,
      sheetName: sheet.categoryName,
      categoryId: sheet.categoryId,
      rowIndex,
      status: 'editing',
    })
    if (imageColumn) draftImageCellsRef.current.add(getImagePreviewCellKey({ sheetId: sheet.sheetId, rowIndex, columnIndex: imageColumn.columnIndex }))
    if (publishedColumn) publishedToggleCellsRef.current.add(getPublishedToggleCellKey({ sheetId: sheet.sheetId, rowIndex, columnIndex: publishedColumn.columnIndex }))
    setDraftRowCount(draftRowsRef.current.size)
    univerAPIRef.current?.getActiveWorkbook()?.getSheetBySheetId(sheet.sheetId)?.refreshCanvas()
  }, [])

  const syncDraftRowsFromChange = useCallback((event: SheetValueChangedEvent) => {
    if (!workbookData) return

    for (const range of event.effectedRanges ?? []) {
      const sheet = workbookData.metadata.sheets.find((candidate) => candidate.sheetId === range.getSheetId())
      const worksheet = univerAPIRef.current?.getActiveWorkbook()?.getSheetBySheetId(range.getSheetId())
      if (!sheet || !worksheet) continue

      const writableColumns = sheet.columns.filter((column) => !column.readOnly)
      for (let rowIndex = Math.max(range.getRow(), sheet.firstDataRowIndex); rowIndex <= range.getLastRow(); rowIndex += 1) {
        const key = rowKey(sheet.sheetId, rowIndex)
        if (workbookBaseline.rows.has(key)) continue

        const isEmpty = writableColumns.every((column) => isBlank(worksheet.getRange(rowIndex, column.columnIndex).getValue()))
        const draft = draftRowsRef.current.get(key)
        if (isEmpty && draft && draft.status !== 'created') {
          draftRowsRef.current.delete(key)
          const imageColumn = sheet.columns.find((column) => column.key === 'imageUrl')
          const publishedColumn = sheet.columns.find((column) => column.key === 'published')
          if (imageColumn) draftImageCellsRef.current.delete(getImagePreviewCellKey({ sheetId: sheet.sheetId, rowIndex, columnIndex: imageColumn.columnIndex }))
          if (publishedColumn) publishedToggleCellsRef.current.delete(getPublishedToggleCellKey({ sheetId: sheet.sheetId, rowIndex, columnIndex: publishedColumn.columnIndex }))
          setDraftRowCount(draftRowsRef.current.size)
          worksheet.refreshCanvas()
        } else if (!isEmpty && !draft) {
          registerDraftRow(sheet, rowIndex)
        }
      }
    }
  }, [registerDraftRow, workbookBaseline.rows, workbookData])

  const rebuildDirtyRowsFromRuntime = useCallback(async (): Promise<DirtyRows> => {
    const fWorkbook = activeWorkbookRef.current ?? (univerAPIRef.current?.getActiveWorkbook() as unknown as SaveableWorkbook | null)
    if (!fWorkbook) {
      return new Map()
    }

    const runtimeWorkbook = (await Promise.resolve(fWorkbook.save())) as unknown as UniverWorkbookSnapshot
    const nextDirtyRows = buildDirtyRowsFromWorkbook(runtimeWorkbook, workbookBaseline)

    for (const [key, override] of tokenOverridesRef.current.entries()) {
      const dirtyRow = nextDirtyRows.get(key)
      if (dirtyRow) {
        dirtyRow.rowToken = override.rowToken
        dirtyRow.baseUpdatedAt = override.baseUpdatedAt
      }
    }

    setDirtyRows(nextDirtyRows)
    if (nextDirtyRows.size > 0) {
      setSaveResult(null)
    }

    return nextDirtyRows
  }, [workbookBaseline])

  const captureRuntimeWorkbook = useCallback(async () => {
    const fWorkbook = activeWorkbookRef.current
    if (!fWorkbook) {
      return
    }

    runtimeWorkbookRef.current = await Promise.resolve(fWorkbook.save())
  }, [])

  useEffect(() => {
    const handleFullscreenChange = () => {
      const isFullscreen = document.fullscreenElement === inventoryGridCardRef.current
      if (isFullscreen === fullscreenStateRef.current) {
        return
      }

      void captureRuntimeWorkbook()
        .catch(() => setFullscreenError('Unable to preserve workbook changes while switching fullscreen mode.'))
        .finally(() => {
          fullscreenStateRef.current = isFullscreen
          setIsInventoryGridFullscreen(isFullscreen)
        })
    }

    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [captureRuntimeWorkbook])

  const handleFullscreenToggle = useCallback(async () => {
    const card = inventoryGridCardRef.current
    if (!card) {
      setFullscreenError('Fullscreen is unavailable because the workbook editor is not ready.')
      return
    }

    try {
      setFullscreenError(null)
      await captureRuntimeWorkbook()
      if (document.fullscreenElement === card) {
        await document.exitFullscreen()
      } else {
        await card.requestFullscreen()
      }
    } catch {
      setFullscreenError('Fullscreen was blocked by the browser. Allow fullscreen and try again.')
    }
  }, [captureRuntimeWorkbook])

  const refreshActiveImagePreviewCanvas = useCallback(() => {
    univerAPIRef.current?.getActiveWorkbook()?.getActiveSheet()?.refreshCanvas()
  }, [])

  const invalidateAffectedImagePreviews = useCallback(
    (event: SheetValueChangedEvent) => {
      const affectedSheetIds = new Set<string>()

      for (const range of event.effectedRanges ?? []) {
        for (const [cellKey, cell] of imagePreviewCellsRef.current.entries()) {
          if (
            cell.sheetId !== range.getSheetId() ||
            cell.rowIndex < range.getRow() ||
            cell.rowIndex > range.getLastRow() ||
            cell.columnIndex < range.getColumn() ||
            cell.columnIndex > range.getLastColumn()
          ) {
            continue
          }

          const worksheet = univerAPIRef.current?.getActiveWorkbook()?.getSheetBySheetId(cell.sheetId)
          const value = worksheet?.getRange(cell.rowIndex, cell.columnIndex).getValue()
          const imageUrl = typeof value === 'string' ? value.trim() : ''
          imagePreviewCacheRef.current.invalidate(imagePreviewUrlsRef.current.get(cellKey))
          imagePreviewCacheRef.current.invalidate(imageUrl)
          imagePreviewUrlsRef.current.set(cellKey, imageUrl)
          affectedSheetIds.add(cell.sheetId)
        }
      }

      const workbook = univerAPIRef.current?.getActiveWorkbook()
      for (const sheetId of affectedSheetIds) {
        workbook?.getSheetBySheetId(sheetId)?.refreshCanvas()
      }
    },
    [],
  )

  useEffect(() => {
    const container = univerContainerRef.current

    if (!container || !workbook) {
      return
    }

    if (workbookSourceRef.current !== workbook) {
      workbookSourceRef.current = workbook
      runtimeWorkbookRef.current = workbook as unknown as IWorkbookData
    }

    const workbookForUniver = runtimeWorkbookRef.current ?? (workbook as unknown as IWorkbookData)
    const imagePreviewCache = imagePreviewCacheRef.current

    activeWorkbookRef.current = null
    univerAPIRef.current = null
    tokenOverridesRef.current.clear()
    imagePreviewCellsRef.current.clear()
    publishedToggleCellsRef.current.clear()
    updatedAtCellsRef.current.clear()
    imagePreviewUrlsRef.current.clear()
    imagePreviewCache.clear()

    const { univer, univerAPI } = createUniver({
      locale: LocaleType.EN_US,
      locales: {
        [LocaleType.EN_US]: enUS,
      },
      presets: [
        UniverSheetsCorePreset({
          container,
          header: true,
          toolbar: true,
          ribbonType: 'classic',
          footer: {
            sheetBar: true,
            statisticBar: true,
            menus: false,
            zoomSlider: true,
            addSheetButtonConfig: { show: false },
          },
          contextMenu: false,
          formulaBar: true,
          disableAutoFocus: true,
        }),
      ],
    })

    const fWorkbook = univerAPI.createWorkbook(workbookForUniver as Partial<IWorkbookData>)
    const disposables: UniverDisposable[] = []
    const eventApi = univerAPI as UniverAPIWithEvents

    univerAPIRef.current = univerAPI
    activeWorkbookRef.current = fWorkbook as unknown as SaveableWorkbook

    let headerSetupFrame: number | undefined
    const initializeHeaders = () => {
      if (!fWorkbook.getActiveSheet()?.getSkeleton()) {
        headerSetupFrame = window.requestAnimationFrame(initializeHeaders)
        return
      }

      for (const sheetMetadata of workbookData.metadata.sheets) {
        const worksheet = fWorkbook.getSheetBySheetId(sheetMetadata.sheetId)
        if (!worksheet) {
          continue
        }

        worksheet.customizeColumnHeader({
          headerStyle: {
            backgroundColor: '#f3f3f3',
            borderColor: '#ededed',
            fontColor: '#525252',
            fontFamily: 'InterVariable, Inter, sans-serif',
            fontSize: 12,
            textAlign: 'left',
            textBaseline: 'middle',
          },
          columnsCfg: Object.fromEntries(sheetMetadata.columns.map((column) => [column.columnIndex, column.title])),
        })
        worksheet.customizeRowHeader({
          headerStyle: {
            backgroundColor: '#f3f3f3',
            borderColor: '#ededed',
            fontColor: '#7c7c7c',
            fontFamily: 'InterVariable, Inter, sans-serif',
            fontSize: 12,
            textAlign: 'center',
            textBaseline: 'middle',
          },
        })
      }
    }
    headerSetupFrame = window.requestAnimationFrame(initializeHeaders)

    univerAPI.registerComponent('verde.inventory.archive-product-icon', Trash2)
    univerAPI.createMenu({
      id: ARCHIVE_TOOLBAR_COMMAND_ID,
      icon: 'verde.inventory.archive-product-icon',
      title: 'Archive product',
      tooltip: 'Archive the selected product',
      action: () => toolbarActionsRef.current.archive(),
      order: 99,
    }).appendTo('ribbon.start.history')

    const refreshArchiveToolbar = () => {
      const button = container.querySelector<HTMLButtonElement>(`[data-u-command="${ARCHIVE_TOOLBAR_COMMAND_ID}"]`)
      if (!button) return

      const enabled = toolbarActionsRef.current.canArchive()
      button.disabled = !enabled
      button.setAttribute('aria-disabled', String(!enabled))
      button.style.cursor = enabled ? '' : 'not-allowed'
      button.style.opacity = enabled ? '' : '0.4'
    }
    refreshArchiveToolbarRef.current = refreshArchiveToolbar
    const refreshArchiveToolbarAfterSelection = () => window.requestAnimationFrame(refreshArchiveToolbar)
    container.addEventListener('pointerup', refreshArchiveToolbarAfterSelection)
    container.addEventListener('keyup', refreshArchiveToolbarAfterSelection)
    window.requestAnimationFrame(refreshArchiveToolbar)

    const toolsMenu = univerAPI.createSubmenu({ id: 'verde.inventory.tools', title: 'Tools', tooltip: 'Inventory workbook tools' })
    toolsMenu.addSubmenu(
      univerAPI.createMenu({
        id: 'verde.inventory.tools.save',
        title: 'Save changes',
        action: () => toolbarActionsRef.current.save(),
      }),
    )
    toolsMenu.addSubmenu(
      univerAPI.createMenu({
        id: 'verde.inventory.tools.refresh',
        title: 'Refresh workbook',
        action: () => toolbarActionsRef.current.refresh(),
      }),
    )
    if (currentUserRole === 'ADMIN' || currentUserRole === 'STORE_KEEPER') {
      toolsMenu.addSubmenu(
        univerAPI.createMenu({
          id: 'verde.inventory.tools.add-product',
          title: 'Add product row',
          action: () => toolbarActionsRef.current.addProduct(),
        }),
      )
    }
    if (currentUserRole === 'ADMIN') {
      toolsMenu.addSubmenu(
        univerAPI.createMenu({
          id: 'verde.inventory.tools.create-category',
          title: 'Create category',
          action: () => toolbarActionsRef.current.createCategory(),
        }),
      )
    }
    toolsMenu.appendTo('ribbon.start.others')

    const imagePreviewCells = getImagePreviewCells(workbookData)
    imagePreviewCellsRef.current = new Map(imagePreviewCells.map((cell) => [getImagePreviewCellKey(cell), cell]))
    publishedToggleCellsRef.current = new Set(getPublishedToggleCells(workbookData).map(getPublishedToggleCellKey))
    updatedAtCellsRef.current = new Set(getUpdatedAtCells(workbookData).map(getDateTimeCellKey))
    imagePreviewUrlsRef.current = new Map(imagePreviewCells.map((cell) => [getImagePreviewCellKey(cell), cell.imageUrl]))

    disposables.push(
      univerAPI.getSheetHooks().onCellRender([
        {
          drawWith: (context, info) => {
            const cellKey = getImagePreviewCellKey({ sheetId: info.subUnitId, rowIndex: info.row, columnIndex: info.col })
            const value = info.data?.v

            if (publishedToggleCellsRef.current.has(cellKey)) {
              drawPublishedToggle(context, info.primaryWithCoord, isPublishedToggleEnabled(value))
              return
            }

            if (updatedAtCellsRef.current.has(cellKey)) {
              drawInventoryDateTime(context, info.primaryWithCoord, value)
              return
            }

            const draft = draftRowsRef.current.get(rowKey(info.subUnitId, info.row))
            if (draftImageCellsRef.current.has(cellKey) && draft) {
              const imageUrl = typeof value === 'string' ? value.trim() : ''
              if (imageUrl) {
                const image = imagePreviewCacheRef.current.get(imageUrl, refreshActiveImagePreviewCanvas)
                drawImagePreview(context, info.primaryWithCoord, image)
              } else {
                drawDraftImageAdd(context, info.primaryWithCoord)
              }
              return
            }

            if (imagePreviewCellsRef.current.has(cellKey)) {
              const imageUrl = stagedImagePreviewUrlsRef.current.get(cellKey) ?? (typeof value === 'string' ? value.trim() : '')
              const image = imagePreviewCacheRef.current.get(imageUrl, refreshActiveImagePreviewCanvas)
              drawImagePreview(context, info.primaryWithCoord, image)
            }
          },
        },
      ]),
    )

    if (typeof eventApi.addEvent === 'function') {
      if (eventApi.Event?.SheetValueChanged) {
        disposables.push(
          eventApi.addEvent(eventApi.Event.SheetValueChanged, (event) => {
            if (saveInFlightRef.current || manualSaveInFlightRef.current) return
            syncDraftRowsFromChange(event as SheetValueChangedEvent)
            void rebuildDirtyRowsFromRuntime()
            invalidateAffectedImagePreviews(event as SheetValueChangedEvent)
          }),
        )
      }

      if (eventApi.Event?.BeforeSheetEditStart) {
        disposables.push(
          eventApi.addEvent(eventApi.Event.BeforeSheetEditStart, (event) => {
            const cellEvent = event as BeforeSheetEditStartEvent
            if (saveInFlightRef.current || manualSaveInFlightRef.current) {
              cellEvent.cancel = true
              return
            }
            const cellKey = getPublishedToggleCellKey({
              sheetId: cellEvent.worksheet.getSheetId(),
              rowIndex: cellEvent.row,
              columnIndex: cellEvent.column,
            })
            const draft = draftRowsRef.current.get(rowKey(cellEvent.worksheet.getSheetId(), cellEvent.row))
            if (draft && draft.status === 'created') {
              cellEvent.cancel = true
              return
            }
            if (
              publishedToggleCellsRef.current.has(cellKey) ||
              draftImageCellsRef.current.has(cellKey) ||
              updatedAtCellsRef.current.has(cellKey) ||
              imagePreviewCellsRef.current.has(cellKey)
            ) {
              cellEvent.cancel = true
            }
          }),
        )
      }

      if (eventApi.Event?.CellClicked) {
        disposables.push(
          eventApi.addEvent(eventApi.Event.CellClicked, (event) => {
            if (saveInFlightRef.current || manualSaveInFlightRef.current) return
            const cellEvent = event as CellClickedEvent
            const cellKey = getPublishedToggleCellKey({
              sheetId: cellEvent.worksheet.getSheetId(),
              rowIndex: cellEvent.row,
              columnIndex: cellEvent.column,
            })

            if (publishedToggleCellsRef.current.has(cellKey)) {
              const range = cellEvent.worksheet.getRange(cellEvent.row, cellEvent.column)
              range.setValue(!isPublishedToggleEnabled(range.getValue()))
              return
            }

            const draft = draftRowsRef.current.get(rowKey(cellEvent.worksheet.getSheetId(), cellEvent.row))
            if (draft && draftImageCellsRef.current.has(cellKey)) {
              if (draft.status === 'created') return
              setImageUrlEditorTarget({
                kind: 'draft',
                sheetId: draft.sheetId,
                rowIndex: draft.rowIndex,
                columnIndex: cellEvent.column,
              })
              return
            }

            const previewCell = imagePreviewCellsRef.current.get(cellKey)
            if (!previewCell) {
              return
            }

            const value = cellEvent.worksheet.getRange(cellEvent.row, cellEvent.column).getValue()
            setImageUrlEditorTarget({ kind: 'persisted', ...previewCell, imageUrl: typeof value === 'string' ? value : '' })
          }),
        )
      }
    }

    return () => {
      if (headerSetupFrame !== undefined) {
        window.cancelAnimationFrame(headerSetupFrame)
      }
      imagePreviewCellsRef.current.clear()
      publishedToggleCellsRef.current.clear()
      updatedAtCellsRef.current.clear()
      imagePreviewUrlsRef.current.clear()
      imagePreviewCache.clear()
      for (const disposable of disposables) {
        disposable.dispose()
      }
      activeWorkbookRef.current = null
      univerAPIRef.current = null
      refreshArchiveToolbarRef.current = () => undefined
      container.removeEventListener('pointerup', refreshArchiveToolbarAfterSelection)
      container.removeEventListener('keyup', refreshArchiveToolbarAfterSelection)
      univer.dispose()
    }
  }, [currentUserRole, invalidateAffectedImagePreviews, isInventoryGridFullscreen, rebuildDirtyRowsFromRuntime, refreshActiveImagePreviewCanvas, syncDraftRowsFromChange, workbook, workbookData])

  const handleApplyImageUrl = useCallback(
    async (target: ImageUrlEditorTarget, imageUrl: string) => {
      const worksheet = univerAPIRef.current?.getActiveWorkbook()?.getSheetBySheetId(target.sheetId)
      if (!worksheet) {
        return
      }

      const cellKey = getImagePreviewCellKey(target)
      imagePreviewCacheRef.current.invalidate(imagePreviewUrlsRef.current.get(cellKey))
      imagePreviewCacheRef.current.invalidate(imageUrl)
      imagePreviewUrlsRef.current.set(cellKey, imageUrl)
      worksheet.getRange(target.rowIndex, target.columnIndex).setValue(imageUrl)
      worksheet.refreshCanvas()
      setImageUrlEditorTarget(null)
    },
    [],
  )

  const clearDraftRows = useCallback(() => {
    draftRowsRef.current.clear()
    draftImageCellsRef.current.clear()
    setDraftRowCount(0)
    setDraftSaveResults([])
  }, [])

  const handleStageImage = useCallback(
    async (target: InventoryImageEditorTarget, image: File) => {
      if (saveInFlightRef.current || manualSaveInFlightRef.current) return
      if (target.kind === 'draft') {
        const key = rowKey(target.sheetId, target.rowIndex)
        const draft = draftRowsRef.current.get(key)
        const worksheet = univerAPIRef.current?.getActiveWorkbook()?.getSheetBySheetId(target.sheetId)
        if (!draft || draft.status === 'created' || !worksheet) return

        const { imageUrl } = await uploadStagedInventoryImageMutation.mutateAsync({ image })
        const cellKey = getImagePreviewCellKey(target)
        imagePreviewCacheRef.current.invalidate(imagePreviewUrlsRef.current.get(cellKey))
        imagePreviewCacheRef.current.invalidate(imageUrl)
        imagePreviewUrlsRef.current.set(cellKey, imageUrl)
        worksheet.getRange(target.rowIndex, target.columnIndex).setValue(imageUrl)
        worksheet.refreshCanvas()
        setStagedImageUploadError(null)
        setImageUrlEditorTarget(null)
        return
      }

      const cellKey = getImagePreviewCellKey(target)
      const existing = stagedImageUploadsRef.current.get(cellKey)
      if (existing) {
        URL.revokeObjectURL(existing.previewUrl)
      }

      const previewUrl = URL.createObjectURL(image)
      stagedImageUploadsRef.current.set(cellKey, { target, image, previewUrl })
      stagedImagePreviewUrlsRef.current.set(cellKey, previewUrl)
      setStagedImageUploadCount(stagedImageUploadsRef.current.size)
      setStagedImageUploadError(null)
      univerAPIRef.current?.getActiveWorkbook()?.getSheetBySheetId(target.sheetId)?.refreshCanvas()
      setImageUrlEditorTarget(null)
    },
    [uploadStagedInventoryImageMutation],
  )

  const getSelectedArchiveTarget = useCallback((): ArchiveTarget | null => {
    const activeRange = univerAPIRef.current?.getActiveWorkbook()?.getActiveRange()
    if (!activeRange || activeRange.getRow() !== activeRange.getLastRow()) return null

    const sheetId = activeRange.getSheetId()
    const sheet = workbookData?.metadata.sheets.find((candidate) => candidate.sheetId === sheetId)
    const selection = activeRange.getRange()
    if (!sheet || selection.startColumn !== 0 || selection.endColumn < sheet.columns.length - 1) return null

    const baseline = workbookBaseline.rows.get(rowKey(sheetId, activeRange.getRow()))
    if (!baseline) return null

    return {
      rowToken: baseline.rowToken,
      sheetName: baseline.sheetName,
      rowIndex: baseline.rowIndex,
    }
  }, [workbookBaseline.rows, workbookData])

  const handleArchiveProduct = useCallback(async () => {
    if (!archiveTarget) return

    try {
      await archiveInventoryWorkbookRowMutation.mutateAsync({ rowToken: archiveTarget.rowToken })
      setArchiveTarget(null)
      await inventoryWorkbookQuery.refetch()
    } catch (error) {
      setStagedImageUploadError(error)
    }
  }, [archiveInventoryWorkbookRowMutation, archiveTarget, inventoryWorkbookQuery])

  const handleArchiveToolbarAction = useCallback(() => {
    const archive = getSelectedArchiveTarget()
    if (!archive || hasClientWork || saveInFlightRef.current || manualSaveInFlightRef.current) return

    setArchiveTarget(archive)
  }, [getSelectedArchiveTarget, hasClientWork])

  const handleAddProductRow = useCallback(() => {
    if (saveInFlightRef.current || manualSaveInFlightRef.current) return
    const activeSheet = univerAPIRef.current?.getActiveWorkbook()?.getActiveSheet()
    const sheetId = activeSheet?.getSheetId()
    const sheetMetadata = workbookData?.metadata.sheets.find((sheet) => sheet.sheetId === sheetId)
    const worksheet = sheetId ? univerAPIRef.current?.getActiveWorkbook()?.getSheetBySheetId(sheetId) : undefined
    const sheet = sheetId ? workbookData?.workbook.sheets[sheetId] : undefined

    if (!activeSheet || !sheetId || !sheetMetadata || !worksheet || !sheet) {
      setStagedImageUploadError(new Error('Select a category sheet before adding a product.'))
      return
    }

    const writableColumns = sheetMetadata.columns.filter((column) => !column.readOnly)
    let rowIndex: number | undefined
    for (let candidate = sheetMetadata.firstDataRowIndex; candidate < sheet.rowCount; candidate += 1) {
      const key = rowKey(sheetId, candidate)
      const isUnused = !workbookBaseline.rows.has(key) && !draftRowsRef.current.has(key)
      const isBlankRow = writableColumns.every((column) => isBlank(worksheet.getRange(candidate, column.columnIndex).getValue()))
      if (isUnused && isBlankRow) {
        rowIndex = candidate
        break
      }
    }

    if (rowIndex === undefined) {
      setStagedImageUploadError(new Error('No buffered row is available. Refresh the workbook before adding another product.'))
      return
    }

    for (const column of writableColumns) {
      const value = column.key === 'price' || column.key === 'totalQuantity' ? 0 : column.key === 'published' ? true : ''
      worksheet.getRange(rowIndex, column.columnIndex).setValue(value)
    }

    registerDraftRow(sheetMetadata, rowIndex)
    setStagedImageUploadError(null)
    worksheet.refreshCanvas()
  }, [registerDraftRow, workbookBaseline.rows, workbookData])

  const handleCreateCategory = useCallback(async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saveInFlightRef.current || manualSaveInFlightRef.current) return
    const name = newCategoryName.trim()
    if (!name) {
      setStagedImageUploadError(new Error('Category name is required.'))
      return
    }

    try {
      await createInventoryGridCategoryMutation.mutateAsync({
        name,
        ...(newCategoryDescription.trim() ? { description: newCategoryDescription.trim() } : {}),
      })
      setIsCreateCategoryOpen(false)
      setNewCategoryName('')
      setNewCategoryDescription('')
      await inventoryWorkbookQuery.refetch()
    } catch (error) {
      setStagedImageUploadError(error)
    }
  }, [createInventoryGridCategoryMutation, inventoryWorkbookQuery, newCategoryDescription, newCategoryName])

  const uploadStagedImagesForManualSave = useCallback(async () => {
    const stagedUploads = [...stagedImageUploadsRef.current.entries()]
    if (stagedUploads.length === 0) {
      return
    }

    setIsSavingStagedImages(true)
    try {
      for (const [cellKey, stagedUpload] of stagedUploads) {
        const { imageUrl } = await uploadInventoryWorkbookImageMutation.mutateAsync({
          rowToken: stagedUpload.target.rowToken,
          image: stagedUpload.image,
        })

        stagedImageUploadsRef.current.delete(cellKey)
        stagedImagePreviewUrlsRef.current.delete(cellKey)
        URL.revokeObjectURL(stagedUpload.previewUrl)
        setStagedImageUploadCount(stagedImageUploadsRef.current.size)
        await handleApplyImageUrl(stagedUpload.target, imageUrl)
      }

      setStagedImageUploadCount(stagedImageUploadsRef.current.size)
    } finally {
      setIsSavingStagedImages(false)
    }
  }, [handleApplyImageUrl, uploadInventoryWorkbookImageMutation])

  const flushDeltaSave = useCallback(
    async (saveMode: 'manual' | 'autosave', shouldRefetch = true) => {
      const hasStagedImages = stagedImageUploadsRef.current.size > 0
      if (!workbookData || (saveMode === 'autosave' && (hasConflict || !getRuntimePreferences()?.general.inventoryAutosave))) {
        return null
      }

      if (saveInFlightRef.current) return null

      saveInFlightRef.current = true
      setSaveResult(null)

      try {
        if (saveMode === 'manual' && hasStagedImages) {
          await uploadStagedImagesForManualSave()
        }

        const currentDirtyRows = await rebuildDirtyRowsFromRuntime()
        if (currentDirtyRows.size === 0) {
          return null
        }

        const clientMutationId = `inventory-workbook-${Date.now()}-${Math.random().toString(36).slice(2)}`
        const changes = [...currentDirtyRows.values()]
        for (const row of changes) {
          const quantity = row.fields.totalQuantity?.newValue
          if (row.fields.totalQuantity && (typeof quantity !== 'number' || !isValidQuantity(quantity))) {
            throw new Error(`${row.sheetName}, row ${row.displayRowNumber}: total quantity must be a non-negative number with up to 3 decimal places.`)
          }
        }
        const result = await saveWorkbookChangesMutation.mutateAsync({
          workbookId: workbookData.workbook.id,
          workbookGeneratedAt: workbookData.metadata.generatedAt,
          clientMutationId,
          saveMode,
          changes,
        })

        setSaveResult(result)
        setHasConflict(result.summary.conflictedRows > 0)

        const successfulRows = new Set<string>()
        for (const row of result.rows) {
          const key = rowKey(row.sheetId, row.rowIndex)
          if ((row.status === 'changed' || row.status === 'skipped') && row.refreshedRowToken && row.refreshedUpdatedAt) {
            tokenOverridesRef.current.set(key, { rowToken: row.refreshedRowToken, baseUpdatedAt: row.refreshedUpdatedAt })
          }
          if (row.status === 'changed' || row.status === 'skipped') {
            successfulRows.add(key)
          }
        }

        setDirtyRows((currentDirtyRows) => {
          const nextDirtyRows = new Map(currentDirtyRows)
          for (const key of successfulRows) {
            nextDirtyRows.delete(key)
          }
          return nextDirtyRows
        })

        if (shouldRefetch && draftRowsRef.current.size === 0 && result.summary.failedRows === 0 && result.summary.conflictedRows === 0) {
          await inventoryWorkbookQuery.refetch()
        }

        return result
      } finally {
        saveInFlightRef.current = false
      }
    },
    [
      hasConflict,
      inventoryWorkbookQuery,
      rebuildDirtyRowsFromRuntime,
      saveWorkbookChangesMutation,
      uploadStagedImagesForManualSave,
      workbookData,
    ],
  )

  const saveDraftRows = useCallback(async () => {
    const fWorkbook = activeWorkbookRef.current ?? (univerAPIRef.current?.getActiveWorkbook() as unknown as SaveableWorkbook | null)
    if (!fWorkbook || !workbookData) return [] as DraftSaveResult[]

    const runtimeWorkbook = (await Promise.resolve(fWorkbook.save())) as unknown as UniverWorkbookSnapshot
    const results = await Promise.all(
      [...draftRowsRef.current.entries()]
        .filter(([, draft]) => draft.status === 'editing' || draft.status === 'failed')
        .map(async ([key, draft]): Promise<DraftSaveResult> => {
          const sheet = workbookData.metadata.sheets.find((candidate) => candidate.sheetId === draft.sheetId)
          const label = `${draft.sheetName} row ${draft.rowIndex + 1}`
          if (!sheet) {
            draft.status = 'failed'
            draft.error = 'The draft category sheet is no longer available.'
            return { key, label, status: 'failed', message: draft.error }
          }

          const payload = buildDraftProductBody(runtimeWorkbook, draft, sheet)
          if ('error' in payload) {
            draft.status = 'failed'
            draft.error = payload.error
            return { key, label, status: 'failed', message: payload.error }
          }

          draft.status = 'creating'
          draft.error = undefined
          try {
            await createInventoryGridProductMutation.mutateAsync({
              category: draft.categoryId,
              body: payload.body,
            })
            draft.status = 'created'
            return { key, label, status: 'created' }
          } catch (error) {
            draft.status = 'failed'
            draft.error = getErrorMessage(error, { context: 'create' })
            return { key, label, status: 'failed', message: draft.error }
          }
        }),
    )

    setDraftSaveResults(results)
    setDraftRowCount(draftRowsRef.current.size)
    return results
  }, [createInventoryGridProductMutation, workbookData])

  useEffect(() => {
    if (!autosaveEnabled || dirtyRows.size === 0 || stagedImageUploadCount > 0 || hasConflict) {
      return
    }

    const timeout = window.setTimeout(() => {
      void flushDeltaSave('autosave').catch(setStagedImageUploadError)
    }, AUTOSAVE_DEBOUNCE_MS)

    return () => window.clearTimeout(timeout)
  }, [autosaveEnabled, dirtyRows, flushDeltaSave, hasConflict, stagedImageUploadCount])

  const handleSave = useCallback(async () => {
    if (manualSaveInFlightRef.current || saveInFlightRef.current) return
    manualSaveInFlightRef.current = true
    setManualSaveLocked(true)
    setStagedImageUploadError(null)
    try {
      const [deltaResult, draftResult] = await Promise.allSettled([
        flushDeltaSave('manual', false),
        saveDraftRows(),
      ])
      if (deltaResult.status === 'rejected') {
        setStagedImageUploadError(deltaResult.reason)
      } else if (deltaResult.value) {
        showWorkbookSaveToast(deltaResult.value)
      }
      if (draftResult.status === 'rejected') {
        setStagedImageUploadError(draftResult.reason)
      }

      const deltaHasProblems = deltaResult.status === 'rejected' || (
        deltaResult.value !== null &&
        (deltaResult.value.summary.failedRows > 0 || deltaResult.value.summary.conflictedRows > 0)
      )
      const hasUnresolvedDrafts = [...draftRowsRef.current.values()].some((draft) => draft.status !== 'created')

      if (!deltaHasProblems && !hasUnresolvedDrafts && stagedImageUploadsRef.current.size === 0) {
        const refresh = await inventoryWorkbookQuery.refetch()
        if (!refresh.isError) clearDraftRows()
      }
    } catch (error) {
      setStagedImageUploadError(error)
    } finally {
      manualSaveInFlightRef.current = false
      setManualSaveLocked(false)
    }
  }, [clearDraftRows, flushDeltaSave, inventoryWorkbookQuery, saveDraftRows])

  const isSaving = manualSaveLocked || saveWorkbookChangesMutation.isPending || archiveInventoryWorkbookRowMutation.isPending || isSavingStagedImages || createInventoryGridProductMutation.isPending || uploadStagedInventoryImageMutation.isPending
  const isWorkbookFetching = inventoryWorkbookQuery.isFetching
  const refetchWorkbook = inventoryWorkbookQuery.refetch
  const workbookNeedsRefresh = needsWorkbookRefresh || inventoryWorkbookQuery.isStale
  const hasLocalSessionWork = hasClientWork || Boolean(imageUrlEditorTarget) || Boolean(archiveTarget) || isCreateCategoryOpen
  const refreshMode = getWorkbookRefreshMode(hasLocalSessionWork, workbookNeedsRefresh)

  const refreshWorkbookSafely = useCallback(async () => {
    if (refreshInFlightRef.current || saveInFlightRef.current || manualSaveInFlightRef.current || isSaving || isWorkbookFetching || !workbookData) {
      setNeedsWorkbookRefresh(true)
      return false
    }

    refreshInFlightRef.current = true
    try {
      const liveDirtyRows = await rebuildDirtyRowsFromRuntime()
      const unresolvedDrafts = [...draftRowsRef.current.values()].some((draft) => draft.status !== 'created')
      if (liveDirtyRows.size > 0 || unresolvedDrafts || stagedImageUploadsRef.current.size > 0 || imageUrlEditorTarget || archiveTarget || isCreateCategoryOpen || saveInFlightRef.current || manualSaveInFlightRef.current) {
        setNeedsWorkbookRefresh(true)
        return false
      }

      const refreshed = await refetchWorkbook()
      setNeedsWorkbookRefresh(refreshed.isError)
      return !refreshed.isError
    } catch {
      setNeedsWorkbookRefresh(true)
      return false
    } finally {
      refreshInFlightRef.current = false
    }
  }, [archiveTarget, imageUrlEditorTarget, isCreateCategoryOpen, isSaving, isWorkbookFetching, rebuildDirtyRowsFromRuntime, refetchWorkbook, workbookData])

  const handleRefreshClick = useCallback(() => {
    if (isSaving || isWorkbookFetching || saveInFlightRef.current || manualSaveInFlightRef.current) return
    if (refreshMode === 'confirm-discard') {
      setRefreshConfirmOpen(true)
      return
    }
    if (refreshMode === 'disabled') return
    void refreshWorkbookSafely()
  }, [isSaving, isWorkbookFetching, refreshMode, refreshWorkbookSafely])

  const reloadWorkbookDiscardingChanges = useCallback(async () => {
    if (isSaving || saveInFlightRef.current || manualSaveInFlightRef.current) throw new Error('Wait for the current save to finish.')
    setRefreshError(null)
    try {
      const latest = await getInventoryWorkbook({ categories: 'all' })
      if (saveInFlightRef.current || manualSaveInFlightRef.current) throw new Error('A save started while reloading. Try again after it finishes.')

      for (const staged of stagedImageUploadsRef.current.values()) URL.revokeObjectURL(staged.previewUrl)
      stagedImageUploadsRef.current.clear()
      stagedImagePreviewUrlsRef.current.clear()
      setStagedImageUploadCount(0)
      setImageUrlEditorTarget(null)
      setArchiveTarget(null)
      setIsCreateCategoryOpen(false)
      setNewCategoryName('')
      setNewCategoryDescription('')
      setDirtyRows(new Map())
      setHasConflict(false)
      setSaveResult(null)
      setStagedImageUploadError(null)
      tokenOverridesRef.current.clear()
      runtimeWorkbookRef.current = null
      workbookSourceRef.current = undefined
      imagePreviewCacheRef.current.clear()
      clearDraftRows()
      queryClient.setQueryData(inventoryWorkbookQueryKeys.workbook(currentUserRole), latest)
      setNeedsWorkbookRefresh(false)
    } catch (error) {
      setRefreshError(getErrorMessage(error, { context: 'load' }))
      throw error
    }
  }, [clearDraftRows, currentUserRole, isSaving, queryClient])

  useEffect(() => {
    const version = runtime.data?.version
    if (version === undefined) return
    if (runtimeVersionRef.current === undefined) {
      runtimeVersionRef.current = version
      return
    }
    if (runtimeVersionRef.current === version) return
    runtimeVersionRef.current = version
    setNeedsWorkbookRefresh(true)
  }, [runtime.data?.version])

  useEffect(() => {
    if (!workbookData || !workbookNeedsRefresh) {
      autoRefreshAttemptedRef.current = false
      return
    }
    if (hasLocalSessionWork || isSaving || isWorkbookFetching || saveInFlightRef.current || manualSaveInFlightRef.current || autoRefreshAttemptedRef.current) return
    autoRefreshAttemptedRef.current = true
    void refreshWorkbookSafely()
  }, [hasLocalSessionWork, isSaving, isWorkbookFetching, refreshWorkbookSafely, workbookData, workbookNeedsRefresh])

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return
      if (hasLocalSessionWork || isSaving || saveInFlightRef.current || manualSaveInFlightRef.current) {
        setNeedsWorkbookRefresh(true)
        return
      }
      autoRefreshAttemptedRef.current = false
      void refreshWorkbookSafely()
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [hasLocalSessionWork, isSaving, refreshWorkbookSafely])

  useEffect(() => {
    toolbarActionsRef.current = {
      refresh: handleRefreshClick,
      save: () => {
        if (workbookData && hasClientWork && !isSaving && !inventoryWorkbookQuery.isFetching) {
          void handleSave()
        }
      },
      archive: handleArchiveToolbarAction,
      canArchive: () => !isSaving && !hasClientWork && !saveInFlightRef.current && !manualSaveInFlightRef.current && getSelectedArchiveTarget() !== null,
      addProduct: handleAddProductRow,
      createCategory: () => {
        if (hasClientWork || isSaving || saveInFlightRef.current || manualSaveInFlightRef.current) {
          setStagedImageUploadError(new Error('Save or resolve workbook changes before creating a category.'))
          return
        }
        setIsCreateCategoryOpen(true)
      },
    }
    refreshArchiveToolbarRef.current()
  }, [getSelectedArchiveTarget, handleAddProductRow, handleArchiveToolbarAction, handleRefreshClick, handleSave, hasClientWork, inventoryWorkbookQuery.isFetching, isSaving, workbookData])

  const saveButtonText = isSaving
    ? 'Saving...'
    : hasClientWork
      ? `Save ${dirtyRowCount} row${dirtyRowCount === 1 ? '' : 's'} / ${dirtyCellCount} cell${dirtyCellCount === 1 ? '' : 's'}${draftRowCount > 0 ? ` · ${draftRowCount} new product${draftRowCount === 1 ? '' : 's'}` : ''}${stagedImageUploadCount > 0 ? ` · ${stagedImageUploadCount} image${stagedImageUploadCount === 1 ? '' : 's'} staged` : ''}`
      : 'Saved'

  const statusText = isSaving
    ? 'Saving'
    : hasConflict
      ? 'Conflict'
      : saveWorkbookChangesMutation.isError
        ? 'Save failed'
        : hasClientWork
          ? 'Unsaved'
          : workbookNeedsRefresh
            ? 'Out of date'
            : 'Saved'

  const openColumnPicker = () => {
    setSelectedWorkbookColumns(runtime.data?.general.inventoryWorkbookColumns ?? [])
    setIsColumnPickerOpen(true)
  }

  const saveWorkbookColumns = async () => {
    if (!runtime.data) return
    try {
      await updateSettingsMutation.mutateAsync({
        section: 'general',
        payload: {
          version: runtime.data.version,
          values: { ...runtime.data.general, inventoryWorkbookColumns: selectedWorkbookColumns },
          acknowledgeImpact: false,
        },
      })
      setIsColumnPickerOpen(false)
      const refreshed = await inventoryWorkbookQuery.refetch()
      if (refreshed.isError) {
        setNeedsWorkbookRefresh(true)
        toast.warning('Workbook columns were saved, but the sheet could not refresh. Reload latest to see the new layout.')
        return
      }
      toast.success('Workbook columns saved for all users.')
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'update' }))
    }
  }

  return (
    <section className="space-y-6">
      <PageHeader
        title="Inventory Grid"
        subtitle="Edit inventory values, then click Save. Changes are validated server-side before updating stock. Use the sheet tabs below to switch categories."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {currentUserRole === 'ADMIN' ? (
              <Button
                type="button"
                variant="secondary"
                disabled={!runtime.data || hasClientWork || isSaving || inventoryWorkbookQuery.isFetching || updateSettingsMutation.isPending}
                title={hasClientWork ? 'Save or resolve workbook changes before changing columns.' : 'Choose the columns shown to every workbook user'}
                onClick={openColumnPicker}
              >
                <Columns3 className="size-4" />
                Columns
              </Button>
            ) : null}
            {currentUserRole === 'ADMIN' ? (
              <Button
                type="button"
                variant="secondary"
                disabled={hasClientWork || isSaving || inventoryWorkbookQuery.isFetching}
                title={
                  hasClientWork
                    ? 'Save or resolve your workbook changes before importing Excel.'
                    : isSaving || inventoryWorkbookQuery.isFetching
                      ? 'Wait for the current save or refresh to finish.'
                      : 'Import new products from an Excel workbook'
                }
                onClick={() => navigate('/admin/inventory-import')}
              >
                <Upload className="size-4" />
                Import Excel
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              disabled={inventoryWorkbookQuery.isFetching || isSaving || refreshMode === 'disabled'}
              title={refreshMode === 'confirm-discard' ? 'Reloading requires confirmation and discards unsaved rows, images, and drafts.' : 'Refresh the latest inventory workbook'}
              onClick={handleRefreshClick}
            >
              <RefreshCw className={cn('size-4', inventoryWorkbookQuery.isFetching && 'animate-spin')} />
              {refreshMode === 'confirm-discard' ? 'Reload latest' : 'Refresh'}
            </Button>
            <Button
              type="button"
              disabled={!workbookData || !hasClientWork || isSaving || inventoryWorkbookQuery.isFetching}
              onClick={() => void handleSave()}
            >
              <Save className={cn('size-4', isSaving && 'animate-pulse')} />
              {saveButtonText}
            </Button>
          </div>
        }
      />

      {workbookNeedsRefresh ? (
        <div className="rounded-lg border border-warning/50 bg-pending-bg px-4 py-3 text-sm text-pending-text" role="status">
          {hasClientWork
            ? 'New inventory data may be available. Your unsaved cells, staged images, and new rows are retained. Save or resolve your changes, or choose Reload latest and confirm to discard them.'
            : hasLocalSessionWork
              ? 'New inventory data may be available while an editing dialog is open. Finish it first, or choose Reload latest and confirm to close it.'
              : 'Inventory data may have changed elsewhere. Refreshing will load the latest workbook.'}
        </div>
      ) : null}
      {refreshError ? <p className="rounded-lg border border-error/30 bg-error/5 px-3 py-2 text-sm text-error" role="alert">{refreshError}</p> : null}

      {inventoryWorkbookQuery.isLoading ? <InventoryGridLoadingState /> : null}

      {inventoryWorkbookQuery.isError ? (
        <InventoryGridErrorState
          error={inventoryWorkbookQuery.error}
          isRetrying={inventoryWorkbookQuery.isFetching}
          onRetry={() => void inventoryWorkbookQuery.refetch()}
        />
      ) : null}

      {saveWorkbookChangesMutation.isError ? <InventoryGridSaveError error={saveWorkbookChangesMutation.error} /> : null}
      {stagedImageUploadError ? <InventoryGridSaveError error={stagedImageUploadError} /> : null}
      {saveResult ? <InventoryGridSaveSummary result={saveResult} /> : null}
      {draftSaveResults.length > 0 ? (
        <div className="rounded-xl border border-border bg-surface p-4 text-sm">
          <p className="font-semibold text-text-primary">New product results</p>
          <ul className="mt-2 space-y-1 text-text-secondary">
            {draftSaveResults.map((result) => (
              <li key={result.key} className={result.status === 'created' ? 'text-green-700' : 'text-red-700'}>
                {result.label}: {result.status === 'created' ? 'created' : result.message ?? 'needs attention'}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <ConfirmDialog
        open={refreshConfirmOpen}
        onOpenChange={setRefreshConfirmOpen}
        title="Reload the latest workbook?"
        description="This discards unsaved cell edits, staged image replacements, and unsaved product rows in this sheet. Nothing will be saved first."
        variant="warning"
        confirmLabel="Discard and reload"
        isLoading={isSaving || inventoryWorkbookQuery.isFetching}
        onConfirm={reloadWorkbookDiscardingChanges}
      />

      <Dialog open={Boolean(archiveTarget)} onOpenChange={(open) => !open && setArchiveTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Archive this product?</DialogTitle>
            <DialogDescription>
              {archiveTarget ? `The product in ${archiveTarget.sheetName}, row ${archiveTarget.rowIndex + 1}, will no longer appear in the workbook. Stock and audit history will remain available.` : ''}
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => {
            event.preventDefault()
            void handleArchiveProduct()
          }}>
            <DialogFormActions
              isSubmitting={archiveInventoryWorkbookRowMutation.isPending}
              submitLabel="Archive product"
              submittingLabel="Archiving..."
              onCancel={() => setArchiveTarget(null)}
            />
          </form>
        </DialogContent>
      </Dialog>

      {currentUserRole === 'ADMIN' ? (
        <Dialog open={isColumnPickerOpen} onOpenChange={setIsColumnPickerOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Workbook columns</DialogTitle>
              <DialogDescription>Choose optional Product fields for every Inventory Workbook user. SKU, Name, Price, Total Quantity, and Updated At always remain visible.</DialogDescription>
            </DialogHeader>
            <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void saveWorkbookColumns() }}>
              <fieldset disabled={updateSettingsMutation.isPending} className="grid max-h-[55dvh] grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
                <legend className="sr-only">Optional workbook columns</legend>
                {workbookColumnOptions.map((column) => {
                  const checked = selectedWorkbookColumns.includes(column.key)
                  return (
                    <label key={column.key} className="flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm text-text-primary">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(event) => setSelectedWorkbookColumns((current) => event.target.checked
                          ? [...current, column.key]
                          : current.filter((key) => key !== column.key))}
                      />
                      {column.label}
                    </label>
                  )
                })}
              </fieldset>
              <DialogFormActions
                isSubmitting={updateSettingsMutation.isPending}
                submitLabel="Save columns"
                submittingLabel="Saving..."
                onCancel={() => setIsColumnPickerOpen(false)}
              />
            </form>
          </DialogContent>
        </Dialog>
      ) : null}

      {currentUserRole === 'ADMIN' ? (
      <Dialog
        open={isCreateCategoryOpen}
        onOpenChange={(open) => {
          setIsCreateCategoryOpen(open)
          if (!open) {
            setNewCategoryName('')
            setNewCategoryDescription('')
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create category</DialogTitle>
            <DialogDescription>Add a local category and refresh the workbook to create its sheet.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={handleCreateCategory}>
            <FormField htmlFor="inventory-category-name" label="Category name">
              <Input
                id="inventory-category-name"
                value={newCategoryName}
                onChange={(event) => setNewCategoryName(event.target.value)}
                disabled={createInventoryGridCategoryMutation.isPending}
              />
            </FormField>
            <FormField htmlFor="inventory-category-description" label="Description" hint="Optional">
              <Input
                id="inventory-category-description"
                value={newCategoryDescription}
                onChange={(event) => setNewCategoryDescription(event.target.value)}
                disabled={createInventoryGridCategoryMutation.isPending}
              />
            </FormField>
            <DialogFormActions
              isSubmitting={createInventoryGridCategoryMutation.isPending}
              submitLabel="Create category"
              submittingLabel="Creating..."
              onCancel={() => setIsCreateCategoryOpen(false)}
            />
          </form>
        </DialogContent>
      </Dialog>
      ) : null}

      <ImageUrlEditorDialog
        target={imageUrlEditorTarget}
        onStage={handleStageImage}
        onClose={() => setImageUrlEditorTarget(null)}
      />

      {workbookData && !inventoryWorkbookQuery.isError ? (
        <div ref={inventoryGridCardRef} className="inventory-grid-workspace inventory-grid-card overflow-hidden rounded-xl border border-border bg-surface">
          <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-text-primary">{workbookName}</h2>
              <p className="text-sm text-text-secondary">
                {productCount ?? 0} products · {sheetCount} workbook sheet{sheetCount === 1 ? '' : 's'} · {statusText}
                {dirtyCellCount > 0 ? ` · ${dirtyRowCount} changed rows / ${dirtyCellCount} cells` : ''}
                {draftRowCount > 0 ? ` · ${draftRowCount} new product${draftRowCount === 1 ? '' : 's'} staged` : ''}
                {autosaveEnabled ? ' · autosave on' : ' · manual save'}
              </p>
            </div>
            <div className="flex w-fit items-center gap-2">
              <span className="inline-flex items-center rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium text-text-secondary">
                Univer workbook
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                aria-label={isInventoryGridFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                onClick={() => void handleFullscreenToggle()}
              >
                {isInventoryGridFullscreen ? <Minimize2 /> : <Maximize2 />}
                {isInventoryGridFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              </Button>
            </div>
          </div>

          {fullscreenError ? (
            <div role="alert" className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
              {fullscreenError}
            </div>
          ) : null}

          {workbook ? (
            <div className={cn('inventory-grid-host h-[72vh] min-h-[560px] overflow-hidden bg-white', isSaving && 'pointer-events-none opacity-80')} aria-busy={isSaving} inert={isSaving}>
              <div ref={univerContainerRef} className="size-full" />
            </div>
          ) : (
            <div className="flex min-h-[260px] items-center justify-center px-4 py-10 text-center">
              <div>
                <h3 className="text-base font-semibold text-text-primary">No workbook found</h3>
                <p className="mt-1 text-sm text-text-secondary">The inventory workbook is empty or unavailable.</p>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </section>
  )
}
