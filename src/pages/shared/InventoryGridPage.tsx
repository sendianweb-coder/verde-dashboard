import { useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { AlertCircle, CheckCircle2, Columns3, EyeOff, Maximize2, Minimize2, Plus, RefreshCw, Save, Search, Trash2, Upload, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import './inventoryGrid.css'
import { getInventoryWorkbook, discardGalleryUpload } from '@/api/inventoryWorkbook.api'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { DialogFormActions } from '@/components/shared/DialogFormActions'
import { FormField } from '@/components/shared/FormField'
import { ProductGalleryDialog, type GalleryViewImage } from '@/components/shared/inventory/ProductGalleryDialog'
import { InventoryColumnManager } from '@/components/shared/inventory/InventoryColumnManager'
import { InventoryDataGrid } from '@/components/shared/inventory/InventoryDataGrid'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  inventoryWorkbookQueryKeys,
  useArchiveInventoryWorkbookRow,
  useCreateInventoryGridCategory,
  useCreateInventoryGridProduct,
  useInventoryWorkbook,
  useLinkGalleryUploads,
  useMutateProductGallery,
  useRetryGallerySync,
  useSaveInventoryWorkbookChanges,
  useUploadGalleryImage,
} from '@/hooks/useInventoryWorkbook'
import { settingsQueryKeys, useRuntimeSettings, useUpdateSettings } from '@/hooks/useSettings'
import { applyRuntimeSettingsUpdate, shouldRefreshInventoryWorkbook } from '@/lib/settingsForm'
import { getErrorMessage } from '@/lib/errors'
import { trackAnalyticsEvent } from '@/lib/analytics'
import {
  getAvailableInventoryColumns,
  getDefaultInventoryColumnLayout,
  getInventoryColumnStorage,
  getInventoryColumnStorageKey,
  normalizeInventoryColumnLayout,
  readInventoryColumnLayout,
  writeInventoryColumnLayout,
  type InventoryColumnLayout,
} from '@/lib/inventoryGrid/columnLayout'
import {
  buildDirtyChanges,
  buildDraftBody,
  buildInventoryGridSession,
  createInventoryGridDraftRow,
  createInventoryGridHistory,
  getSessionRowId,
  reconcileSaveResponse,
  recordInventoryGridEdit,
  redoInventoryGridEdit,
  restoreInventoryGridDraft,
  reapplyStaleInventoryChanges,
  serializeInventoryGridDraft,
  undoInventoryGridEdit,
  validateInventoryField,
  validateInventoryGridStoredDraft,
  type InventoryGridHistory,
  type InventoryGridRow,
  type InventoryGridSession,
  type InventoryGridStoredDraft,
  type InventoryGridStoredChange,
  type InventoryGridStoredProductDraft,
} from '@/lib/inventoryGrid/gridAdapter'
import {
  applyGalleryResponseToRow,
  applyGalleryResponseToSession,
  galleryFileError,
  prepareGalleryUploadOperation,
  hasPendingGalleryWork,
  assertGalleryReloadSafe,
  recoverGalleryRow,
  canReapplyGalleryIntent,
  getRowGallery,
  getRowGalleryImages,
  makeGalleryImageMainKeys,
  MAX_GALLERY_IMAGES,
  moveGalleryImageKeys,
  type GallerySelection,
  type PendingGalleryFile,
} from '@/lib/inventoryGrid/gallery'
import type { GalleryMutationResponse, GalleryMutationPayload } from '@/types/inventoryWorkbook'
import {
  canHideInventoryCategory,
  canManageHiddenInventoryCategories,
  countPersistedCategoryProducts,
  filterVisibleCategorySheets,
  getHiddenCategoryItems,
  setCategoryHidden,
} from '@/lib/inventoryGrid/categoryVisibility'
import { getWorkbookRefreshMode } from '@/lib/inventoryGrid/refreshPolicy'
import { createInventoryProductMatcher, getInventorySearchCounts } from '@/lib/inventoryGrid/search'
import { hasAdminPowers } from '@/lib/roles'
import { cn } from '@/lib/utils'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { useAuthStore } from '@/store/authStore'
import type { CreateInventoryGridProductBody, InventoryWorkbookChangesResponse, InventoryWorkbookWritableField } from '@/types/inventoryWorkbook'
import type { InventoryWorkbookOptionalColumnKey, RuntimeSettings } from '@/types/settings'
import type { GridApi, GridReadyEvent, CellEditRequestEvent, SelectionChangedEvent } from 'ag-grid-community'

const AUTOSAVE_DEBOUNCE_MS = 2_000
const MAX_CHANGED_ROWS = 1_000
const OPTIONAL_COLUMNS: Array<{ key: InventoryWorkbookOptionalColumnKey; label: string }> = [
  ['latinName', 'Latin name'], ['potSize', 'Pot size'], ['height', 'Height'], ['unitOfMeasure', 'UOM'], ['shape', 'Shape'],
  ['origin', 'Origin'], ['colorType', 'Color'], ['variety', 'Variety'], ['grade', 'Grade'], ['potType', 'Pot type'],
  ['supplierName', 'Supplier'], ['salePrice', 'Sale price'], ['imageUrl', 'Image'], ['published', 'Published'], ['featured', 'Featured'],
  ['catalogVisibility', 'Website visibility'], ['tags', 'Tags'], ['brand', 'Brand'], ['costPrice', 'Cost price (admin only)'],
].map(([key, label]) => ({ key: key as InventoryWorkbookOptionalColumnKey, label }))

function LoadingState() {
  return <div className="flex min-h-[360px] items-center justify-center rounded-xl border border-border bg-surface"><RefreshCw className="mr-3 size-4 animate-spin text-verde-600" />Loading inventory workbook...</div>
}
function ErrorState({ error, onRetry, retrying }: { error: unknown; onRetry: () => void; retrying: boolean }) {
  return <div className="rounded-xl border border-border bg-surface p-6"><div className="flex items-start gap-3"><AlertCircle className="mt-1 size-5 text-red-600" /><div><h2 className="font-semibold">Unable to load inventory workbook</h2><p className="mt-1 text-sm text-text-secondary">{getErrorMessage(error, { context: 'load' })}</p><Button className="mt-4" variant="secondary" disabled={retrying} onClick={onRetry}><RefreshCw className="size-4" />Retry</Button></div></div></div>
}
function SaveSummary({ result }: { result: InventoryWorkbookChangesResponse }) {
  const problems = result.rows.filter((row) => row.status === 'failed' || row.status === 'conflict' || row.wordPressSync?.status === 'failed')
  return <div className="rounded-xl border border-border bg-surface p-4" role="status"><div className="flex items-start gap-3"><CheckCircle2 className="mt-1 size-5 text-verde-600" /><div className="min-w-0"><p className="font-semibold">Workbook save complete</p><p className="mt-1 text-sm text-text-secondary">{result.summary.changedRows} changed · {result.summary.skippedRows} unchanged · {result.summary.failedRows} failed · {result.summary.conflictedRows} conflicts</p>{problems.length > 0 ? <ul className="mt-2 space-y-1 text-sm text-red-700">{problems.slice(0, 10).map((row) => <li key={`${row.sheetId}-${row.rowIndex}-${row.code}`}>{row.sheetName} row {row.displayRowNumber}: {row.wordPressSync?.status === 'failed' ? `Saved locally; WordPress sync failed: ${row.wordPressSync.message ?? 'retry through the existing sync workflow'}` : row.message ?? row.code ?? row.status}</li>)}</ul> : null}</div></div></div>
}

type StagedDraftImage = { uploadId: string; attachmentId: number; imageUrl: string; key: string }
type DraftState = 'editing' | 'creating' | 'created' | 'failed'
type InventoryColumnLayoutState = { key: string; layout: InventoryColumnLayout; storageAvailable: boolean }

const EMPTY_INVENTORY_GRID_DRAFT: InventoryGridStoredDraft = { activeSheetId: '', changes: [], staleChanges: [], newProducts: [] }
const validateCategoryDraft = (value: unknown) => value && typeof value === 'object' && !Array.isArray(value) && typeof (value as { name?: unknown }).name === 'string' && typeof (value as { description?: unknown }).description === 'string' ? value as { name: string; description: string } : null
type OptionalColumnDraft = { started: boolean; values: InventoryWorkbookOptionalColumnKey[] }
const EMPTY_OPTIONAL_COLUMN_DRAFT: OptionalColumnDraft = { started: false, values: [] }
const validateOptionalColumnDraft = (value: unknown): OptionalColumnDraft | null => value && typeof value === 'object' && !Array.isArray(value) && typeof (value as { started?: unknown }).started === 'boolean' && Array.isArray((value as { values?: unknown }).values) && (value as { values: unknown[] }).values.every((key) => typeof key === 'string' && OPTIONAL_COLUMNS.some((column) => column.key === key)) ? value as OptionalColumnDraft : null

const validateProductSearch = (value: unknown) => typeof value === 'string' ? value : null

const getFieldFromEvent = (event: CellEditRequestEvent<InventoryGridRow>) => event.colDef.field as InventoryWorkbookWritableField | undefined

export function InventoryGridPage() {
  const didTrackGridOpen = useRef(false)
  useEffect(() => {
    if (didTrackGridOpen.current) return
    didTrackGridOpen.current = true
    trackAnalyticsEvent('inventory_grid_opened')
  }, [])

  const role = useAuthStore((state) => state.role)
  const actorId = useAuthStore((state) => state.user?.id)
  const [storedGridDraft, setStoredGridDraft, clearStoredGridDraft, gridDraftRestored] = usePageSessionState<InventoryGridStoredDraft>('inventory-grid-draft', EMPTY_INVENTORY_GRID_DRAFT, true, validateInventoryGridStoredDraft)
  const [productSearch, setProductSearch] = usePageSessionState('inventory-grid-product-search', '', true, validateProductSearch)
  const searchActive = productSearch.trim().length > 0
  const matchesProduct = useMemo(() => createInventoryProductMatcher(productSearch), [productSearch])
  const [staleGridChanges, setStaleGridChanges] = useState<InventoryGridStoredChange[]>([])
  const [orphanedGridDrafts, setOrphanedGridDrafts] = useState<InventoryGridStoredProductDraft[]>([])
  const [restoredGridWork, setRestoredGridWork] = useState(false)
  const runtime = useRuntimeSettings()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const query = useInventoryWorkbook()
  const saveMutation = useSaveInventoryWorkbookChanges()
  const archiveMutation = useArchiveInventoryWorkbookRow()
  const createMutation = useCreateInventoryGridProduct()
  const galleryUploadMutation = useUploadGalleryImage()
  const galleryLinkMutation = useLinkGalleryUploads()
  const galleryMutation = useMutateProductGallery()
  const gallerySyncMutation = useRetryGallerySync()
  const createCategoryMutation = useCreateInventoryGridCategory()
  const updateSettingsMutation = useUpdateSettings()
  const gridApiRef = useRef<GridApi<InventoryGridRow> | null>(null)
  const sessionSourceRef = useRef<object | null>(null)
  const restoredGridDraftRef = useRef(false)
  const sessionGenerationRef = useRef(0)
  const roleRef = useRef(role)
  const actorRef = useRef(actorId)
  const runtimeWorkbookStateRef = useRef<RuntimeSettings | undefined>(undefined)
  const historyRef = useRef<InventoryGridHistory>(createInventoryGridHistory())
  const draftCounterRef = useRef(0)
  const pendingGalleryRef = useRef(new Map<string, PendingGalleryFile[]>())
  const stagedGalleryRef = useRef(new Map<string, StagedDraftImage[]>())
  const sessionRef = useRef<InventoryGridSession | null>(null)
  const rowsRef = useRef<InventoryGridRow[]>([])
  const busyRef = useRef(false)
  const committingEditorRef = useRef(false)
  const [session, setSessionState] = useState<InventoryGridSession | null>(null)
  const [rows, setRowsState] = useState<InventoryGridRow[]>([])
  const setSession = useCallback((next: InventoryGridSession | null) => {
    sessionRef.current = next
    setSessionState(next)
  }, [])
  const setRows = useCallback((next: InventoryGridRow[] | ((current: InventoryGridRow[]) => InventoryGridRow[])) => {
    rowsRef.current = typeof next === 'function' ? next(rowsRef.current) : next
    setRowsState(rowsRef.current)
  }, [])
  const [pendingGallery, setPendingGalleryState] = useState<Map<string, PendingGalleryFile[]>>(new Map())
  const [stagedGallery, setStagedGalleryState] = useState<Map<string, StagedDraftImage[]>>(new Map())
  const [gallerySelection, setGallerySelection] = useState<GallerySelection | null>(null)
  const galleryBusyRef = useRef(new Set<string>())
  const [galleryBusyRows, setGalleryBusyRows] = useState<ReadonlySet<string>>(new Set())
  const [galleryConflictIntents, setGalleryConflictIntents] = useState(new Map<string, GalleryMutationPayload>())
  const [galleryConflictConfirm, setGalleryConflictConfirm] = useState(false)
  const acquireGalleryRow = useCallback((rowId: string) => {
    if (galleryBusyRef.current.has(rowId)) return false
    galleryBusyRef.current.add(rowId)
    setGalleryBusyRows(new Set(galleryBusyRef.current))
    return true
  }, [])
  const releaseGalleryRow = useCallback((rowId: string, generation: number) => {
    if (sessionGenerationRef.current !== generation) return
    galleryBusyRef.current.delete(rowId)
    setGalleryBusyRows(new Set(galleryBusyRef.current))
  }, [])
  const setPendingGallery = useCallback((updater: (current: Map<string, PendingGalleryFile[]>) => Map<string, PendingGalleryFile[]>) => {
    pendingGalleryRef.current = updater(pendingGalleryRef.current)
    setPendingGalleryState(new Map(pendingGalleryRef.current))
  }, [])
  const setStagedGallery = useCallback((updater: (current: Map<string, StagedDraftImage[]>) => Map<string, StagedDraftImage[]>) => {
    stagedGalleryRef.current = updater(stagedGalleryRef.current)
    setStagedGalleryState(new Map(stagedGalleryRef.current))
  }, [])
  const [activeSheetId, setActiveSheetId] = useState('')
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null)
  const [draftStates, setDraftStates] = useState<Map<string, DraftState>>(new Map())
  const [draftFocusId, setDraftFocusId] = useState<string | null>(null)
  const handleDraftFocused = useCallback(() => setDraftFocusId(null), [])
  const [draftResults, setDraftResults] = useState<Array<{ id: string; message: string; ok: boolean }>>([])
  const validationErrorsRef = useRef(new Map<string, string>())
  const [validationErrors, setValidationErrorsState] = useState<Map<string, string>>(new Map())
  const setValidationErrors = useCallback((next: Map<string, string> | ((current: Map<string, string>) => Map<string, string>)) => {
    validationErrorsRef.current = typeof next === 'function' ? next(validationErrorsRef.current) : next
    setValidationErrorsState(validationErrorsRef.current)
  }, [])
  const [isEditing, setIsEditing] = useState(false)
  const [saveResult, setSaveResult] = useState<InventoryWorkbookChangesResponse | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const [refreshConfirmOpen, setRefreshConfirmOpen] = useState(false)
  const [refreshError, setRefreshError] = useState<string | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [fullscreenError, setFullscreenError] = useState<string | null>(null)
  const [columnDraft, setColumnDraft, clearColumnDraft, columnDraftRestored] = usePageSessionState<OptionalColumnDraft>('inventory-grid-shared-columns-draft', EMPTY_OPTIONAL_COLUMN_DRAFT, true, validateOptionalColumnDraft)
  const selectedColumns = columnDraft.values
  const [columnPickerOpen, setColumnPickerOpen] = useState(columnDraftRestored && columnDraft.started)
  const [manageColumnsOpen, setManageColumnsOpen] = useState(false)
  const [hiddenCategoriesOpen, setHiddenCategoriesOpen] = useState(false)
  const [hiddenCategoriesError, setHiddenCategoriesError] = useState<string | null>(null)
  const [columnLayoutState, setColumnLayoutState] = useState<InventoryColumnLayoutState | null>(null)
  const [categoryDraft, setCategoryDraft, clearCategoryDraft, categoryDraftRestored] = usePageSessionState('inventory-grid-category-draft', { name: '', description: '' }, true, validateCategoryDraft)
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(categoryDraftRestored && Boolean(categoryDraft.name || categoryDraft.description))
  const categoryName = categoryDraft.name
  const categoryDescription = categoryDraft.description
  const setCategoryName = (name: string) => setCategoryDraft((current) => ({ ...current, name }))
  const setCategoryDescription = (description: string) => setCategoryDraft((current) => ({ ...current, description }))
  const closeCategoryDialog = (open: boolean) => { setCategoryDialogOpen(open); if (!open) clearCategoryDraft() }
  const closeColumnPicker = (open: boolean) => { setColumnPickerOpen(open); if (!open) clearColumnDraft() }
  const setSelectedColumns = (update: (current: InventoryWorkbookOptionalColumnKey[]) => InventoryWorkbookOptionalColumnKey[]) => setColumnDraft((current) => ({ started: true, values: update(current.values) }))
  const [archiveTarget, setArchiveTarget] = useState<InventoryGridRow | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [needsRefresh, setNeedsRefresh] = useState(false)
  const gridCardRef = useRef<HTMLDivElement>(null)
  const autosaveEnabled = runtime.data?.general.inventoryAutosave === true
  const setBusy = useCallback((busy: boolean) => {
    busyRef.current = busy
    setIsSaving(busy)
  }, [])

  const assertCurrentSession = useCallback((generation: number, sessionRole: typeof role) => {
    if (sessionGenerationRef.current !== generation || useAuthStore.getState().role !== sessionRole || actorRef.current !== useAuthStore.getState().user?.id) throw new Error('The inventory session changed. Reload the current session before continuing.')
  }, [])

  const initializeSession = useCallback((source: InventoryWorkbookResponseLike, restoreSavedDraft = true) => {
    sessionGenerationRef.current += 1
    const next = buildInventoryGridSession(source, roleRef.current)
    const restored = restoreSavedDraft && !restoredGridDraftRef.current && gridDraftRestored
      ? restoreInventoryGridDraft(next, storedGridDraft)
      : null
    const nextRows = restored?.rows ?? next.rows
    setSession(next)
    setRows(nextRows)
    setActiveSheetId(restored?.activeSheetId ?? (next.sheets.some((sheet) => sheet.sheetId === activeSheetId) ? activeSheetId : next.sheets[0]?.sheetId ?? ''))
    setSelectedRowId(null)
    setDraftStates(new Map(nextRows.filter((row) => row.kind === 'draft').map((row) => [row.id, 'editing'])))
    draftCounterRef.current = Math.max(0, ...nextRows.filter((row) => row.kind === 'draft').map((row) => (row.draftOrder ?? -1) + 1))
    setDraftFocusId(null)
    setValidationErrors(new Map())
    setStaleGridChanges(restored?.staleChanges ?? [])
    setOrphanedGridDrafts(restored?.orphanedDrafts ?? [])
    setRestoredGridWork(Boolean(restored && (storedGridDraft.changes.length || storedGridDraft.staleChanges.length || storedGridDraft.newProducts.length)))
    if (restoreSavedDraft) restoredGridDraftRef.current = true
    historyRef.current = createInventoryGridHistory()
    setConflict(Boolean(restored?.staleChanges.length))
    setSaveResult(null)
    sessionSourceRef.current = source
  }, [activeSheetId, gridDraftRestored, setRows, setSession, setValidationErrors, storedGridDraft])

  const revokePending = useCallback((items: readonly PendingGalleryFile[]) => {
    for (const item of items) URL.revokeObjectURL(item.previewUrl)
  }, [])

  const clearGalleryWork = useCallback(() => {
    const uploadIds = new Set([...stagedGalleryRef.current.values()].flat().map((image) => image.uploadId))
    for (const item of [...pendingGalleryRef.current.values()].flat()) uploadIds.add(item.uploadId ?? item.operationId ?? item.id)
    for (const uploadId of uploadIds) void discardGalleryUpload(uploadId).catch(() => undefined)
    for (const items of pendingGalleryRef.current.values()) revokePending(items)
    galleryBusyRef.current.clear()
    setGalleryBusyRows(new Set())
    setGalleryConflictIntents(new Map())
    pendingGalleryRef.current = new Map()
    stagedGalleryRef.current = new Map()
    setPendingGalleryState(new Map())
    setStagedGalleryState(new Map())
  }, [revokePending])

  useEffect(() => {
    if (roleRef.current !== role || actorRef.current !== actorId) {
      roleRef.current = role
      actorRef.current = actorId
      sessionGenerationRef.current += 1
      sessionSourceRef.current = null
      clearGalleryWork()
      historyRef.current = createInventoryGridHistory()
      restoredGridDraftRef.current = false
      setStaleGridChanges([])
      setOrphanedGridDrafts([])
      setRestoredGridWork(false)
      setValidationErrors(new Map())
      setGallerySelection(null)
      setArchiveTarget(null)
      setCategoryDialogOpen(false)
      setColumnPickerOpen(false)
      setManageColumnsOpen(false)
      setHiddenCategoriesOpen(false)
      setHiddenCategoriesError(null)
      setColumnLayoutState(null)
      setSession(null)
      setRows([])
    }
  }, [actorId, clearGalleryWork, role, setRows, setSession, setValidationErrors])

  useEffect(() => {
    if (query.data && sessionSourceRef.current === null) initializeSession(query.data)
  }, [initializeSession, query.data])

  useEffect(() => () => {
    sessionGenerationRef.current += 1
    for (const items of pendingGalleryRef.current.values()) for (const item of items) {
      URL.revokeObjectURL(item.previewUrl)
      void discardGalleryUpload(item.uploadId ?? item.operationId ?? item.id).catch(() => undefined)
    }
    for (const items of stagedGalleryRef.current.values()) for (const item of items) void discardGalleryUpload(item.uploadId).catch(() => undefined)
    pendingGalleryRef.current.clear()
    stagedGalleryRef.current.clear()
  }, [])

  const hiddenCategoryIds = useMemo(() => runtime.data?.general.inventoryHiddenCategoryIds ?? [], [runtime.data?.general.inventoryHiddenCategoryIds])
  const visibleSheets = useMemo(() => filterVisibleCategorySheets(session?.sheets ?? [], hiddenCategoryIds, rows), [hiddenCategoryIds, rows, session?.sheets])
  const visibleSheetIds = useMemo(() => new Set(visibleSheets.map((sheet) => sheet.sheetId)), [visibleSheets])
  const activeSheet = useMemo(() => visibleSheets.find((sheet) => sheet.sheetId === activeSheetId) ?? visibleSheets[0], [activeSheetId, visibleSheets])
  const canManageHiddenCategories = canManageHiddenInventoryCategories(role)
  const hiddenCategoryItems = useMemo(() => getHiddenCategoryItems(hiddenCategoryIds, session?.sheets ?? []), [hiddenCategoryIds, session?.sheets])

  useEffect(() => {
    if (!session) return
    if (!visibleSheets.some((sheet) => sheet.sheetId === activeSheetId)) setActiveSheetId(visibleSheets[0]?.sheetId ?? '')
  }, [activeSheetId, session, visibleSheets])
  const availableColumns = useMemo(() => activeSheet ? getAvailableInventoryColumns(activeSheet.columns, role) : [], [activeSheet, role])
  const columnLayoutKey = useMemo(() => activeSheet && role ? getInventoryColumnStorageKey(role, activeSheet.categoryId) : '', [activeSheet, role])
  const availableColumnSignature = useMemo(() => availableColumns.map((column) => `${column.key}:${column.title}:${column.alwaysVisible ?? ''}:${column.minimumRole ?? ''}`).join('|'), [availableColumns])

  useEffect(() => {
    if (!activeSheet || !columnLayoutKey) return
    const result = readInventoryColumnLayout(getInventoryColumnStorage(), columnLayoutKey, activeSheet.columns, role)
    setColumnLayoutState({ key: columnLayoutKey, layout: result.layout, storageAvailable: result.storageAvailable })
  }, [activeSheet, activeSheet?.categoryId, availableColumnSignature, columnLayoutKey, role])

  const columnLayout = useMemo(
    () => normalizeInventoryColumnLayout(columnLayoutState?.key === columnLayoutKey ? columnLayoutState.layout : undefined, activeSheet?.columns ?? [], role),
    [activeSheet, columnLayoutKey, columnLayoutState, role],
  )
  const columnStorageAvailable = columnLayoutState?.key === columnLayoutKey ? columnLayoutState.storageAvailable : Boolean(getInventoryColumnStorage())
  const handleColumnLayoutChange = useCallback((next: InventoryColumnLayout) => {
    if (!activeSheet || !columnLayoutKey) return
    const normalized = normalizeInventoryColumnLayout(next, activeSheet.columns, role)
    const storageAvailable = writeInventoryColumnLayout(getInventoryColumnStorage(), columnLayoutKey, normalized)
    setColumnLayoutState({ key: columnLayoutKey, layout: normalized, storageAvailable })
  }, [activeSheet, columnLayoutKey, role])
  const resetColumnLayout = useCallback(() => {
    if (!activeSheet || !columnLayoutKey) return
    handleColumnLayoutChange(getDefaultInventoryColumnLayout(activeSheet.columns, role))
  }, [activeSheet, columnLayoutKey, handleColumnLayoutChange, role])

  const activeRows = useMemo(() => rows.filter((row) => row.sheetId === activeSheet?.sheetId), [activeSheet?.sheetId, rows])
  const activeCategoryPersistedProductCount = useMemo(() => activeSheet ? countPersistedCategoryProducts(rows, activeSheet.categoryId) : 0, [activeSheet, rows])
  const canHideActiveCategory = canHideInventoryCategory(role, activeCategoryPersistedProductCount)
  const searchCounts = useMemo(() => getInventorySearchCounts(rows, visibleSheets.map((sheet) => sheet.sheetId), matchesProduct), [matchesProduct, rows, visibleSheets])
  const dirtyChanges = useMemo(() => session ? buildDirtyChanges(rows, session) : [], [rows, session])
  const unresolvedDrafts = useMemo(() => rows.filter((row) => row.kind === 'draft' && draftStates.get(row.id) !== 'created'), [draftStates, rows])

  useEffect(() => {
    if (!session || !actorId) return
    const next = serializeInventoryGridDraft(rows, session, activeSheetId, staleGridChanges, orphanedGridDrafts)
    if (JSON.stringify(next) !== JSON.stringify(storedGridDraft)) setStoredGridDraft(next)
  }, [activeSheetId, actorId, orphanedGridDrafts, rows, session, setStoredGridDraft, staleGridChanges, storedGridDraft])
  const activePinnedDraftIds = useMemo(() => new Set(unresolvedDrafts.filter((row) => row.sheetId === activeSheet?.sheetId).map((row) => row.id)), [activeSheet?.sheetId, unresolvedDrafts])
  const hasStagedImages = useMemo(
    () =>
      [...pendingGallery.values()].some((items) => items.length > 0) ||
      [...stagedGallery.values()].some((items) => items.length > 0),
    [pendingGallery, stagedGallery],
  )
  const hasPendingChanges = dirtyChanges.length > 0 || unresolvedDrafts.length > 0 || hasStagedImages || validationErrors.size > 0 || staleGridChanges.length > 0 || orphanedGridDrafts.length > 0
  const hasLocalWork = hasPendingChanges || galleryBusyRows.size > 0 || isEditing || Boolean(gallerySelection) || Boolean(archiveTarget) || categoryDialogOpen || columnPickerOpen
  const hasOpenDialog = Boolean(gallerySelection) || Boolean(archiveTarget) || categoryDialogOpen || columnPickerOpen || manageColumnsOpen || hiddenCategoriesOpen

  useEffect(() => {
    if (restoredGridWork && dirtyChanges.length === 0 && unresolvedDrafts.length === 0 && staleGridChanges.length === 0 && orphanedGridDrafts.length === 0) setRestoredGridWork(false)
  }, [dirtyChanges.length, orphanedGridDrafts.length, restoredGridWork, staleGridChanges.length, unresolvedDrafts.length])
  const dirtyCellCount = dirtyChanges.reduce((total, change) => total + Object.keys(change.fields).length, 0)
  const workbookNeedsRefresh = needsRefresh || query.isStale
  const refreshMode = getWorkbookRefreshMode(hasLocalWork, workbookNeedsRefresh)
  const productCount = rows.filter((row) => row.kind === 'persisted' && visibleSheetIds.has(row.sheetId)).length

  const updateRows = setRows

  const handleEdit = useCallback((event: CellEditRequestEvent<InventoryGridRow>) => {
    const field = getFieldFromEvent(event)
    if (busyRef.current && !committingEditorRef.current || !field || !event.data || !sessionRef.current?.writableColumnsBySheet.get(event.data.sheetId)?.has(field) || event.data.kind === 'persisted' && !event.data.rowToken || event.data.kind === 'draft' && draftStates.get(event.data.id) === 'created') return
    const validation = validateInventoryField(field, event.newValue)
    const errorKey = `${event.data.id}:${field}`
    setValidationErrors((current) => {
      const next = new Map(current)
      if (validation.valid) next.delete(errorKey)
      else next.set(errorKey, validation.message)
      return next
    })
    updateRows((current) => current.map((row) => row.id === event.data?.id ? { ...row, [field]: validation.value, error: validation.valid ? undefined : validation.message } : row))
    historyRef.current = recordInventoryGridEdit(historyRef.current, { rowId: event.data.id, field, before: validateInventoryField(field, event.oldValue).value, after: validation.value })
    if (validation.valid) setSaveError(null)
  }, [draftStates, setValidationErrors, updateRows])

  useEffect(() => {
    const handleHistoryKey = (event: KeyboardEvent) => {
      if (busyRef.current || gallerySelection || archiveTarget || categoryDialogOpen || columnPickerOpen || hiddenCategoriesOpen || !(event.ctrlKey || event.metaKey) || !['z', 'Z'].includes(event.key)) return
      const target = event.target as HTMLElement | null
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable) return
      const result = event.shiftKey ? redoInventoryGridEdit(historyRef.current) : undoInventoryGridEdit(historyRef.current)
      if (!result.entry) return
      event.preventDefault()
      historyRef.current = result.history
      const validation = validateInventoryField(result.entry.field, event.shiftKey ? result.entry.after : result.entry.before)
      updateRows((current) => current.map((row) => row.id === result.entry?.rowId ? { ...row, [result.entry.field]: validation.value, error: validation.valid ? undefined : validation.message } : row))
      setValidationErrors((current) => {
        const next = new Map(current)
        const key = `${result.entry?.rowId}:${result.entry?.field}`
        if (validation.valid) next.delete(key)
        else next.set(key, validation.message)
        return next
      })
    }
    window.addEventListener('keydown', handleHistoryKey)
    return () => window.removeEventListener('keydown', handleHistoryKey)
  }, [archiveTarget, categoryDialogOpen, columnPickerOpen, gallerySelection, hiddenCategoriesOpen, setValidationErrors, updateRows])

  const handleGridReady = useCallback((event: GridReadyEvent<InventoryGridRow>) => { gridApiRef.current = event.api }, [])

  const handleSelectionChanged = useCallback((event: SelectionChangedEvent<InventoryGridRow>) => {
    setSelectedRowId(event.api.getSelectedRows().find((row) => row.kind === 'persisted')?.id ?? null)
  }, [])

  const addDraft = useCallback(() => {
    if (!activeSheet || busyRef.current || hasLocalWork && conflict) return
    const draftOrder = draftCounterRef.current++
    const id = `draft:${activeSheet.sheetId}:${Date.now()}:${draftOrder}`
    const draft = createInventoryGridDraftRow(activeSheet, rows, id, draftOrder)
    updateRows((current) => [...current, draft])
    setDraftStates((current) => new Map(current).set(id, 'editing'))
    setDraftFocusId(id)
    setActiveSheetId(activeSheet.sheetId)
    setSaveError(null)
  }, [activeSheet, conflict, hasLocalWork, rows, updateRows])

  const reapplyRetainedChanges = useCallback(() => {
    const currentSession = sessionRef.current
    if (!currentSession || staleGridChanges.length === 0) return
    const result = reapplyStaleInventoryChanges(rowsRef.current, currentSession, staleGridChanges)
    setRows(result.rows)
    setStaleGridChanges(result.remaining)
    setConflict(result.remaining.length > 0)
    setRestoredGridWork(true)
    setSaveError(result.remaining.length ? 'Some retained edits target rows or fields that are no longer available.' : null)
  }, [setRows, staleGridChanges])

  const getGalleryItems = useCallback((row: InventoryGridRow): GalleryViewImage[] => {
    if (row.kind === 'draft') {
      return (stagedGallery.get(row.id) ?? []).map((image) => ({ key: image.key, url: image.imageUrl, attachmentId: image.attachmentId }))
    }
    const gallery = getRowGallery(row)
    if (gallery) return gallery.images.map(({ key, url, attachmentId }) => ({ key, url, attachmentId }))
    // Server builds without gallery metadata still render the legacy main image.
    const legacyUrl = typeof row.imageUrl === 'string' ? row.imageUrl : ''
    return legacyUrl ? [{ key: `u:${legacyUrl}`, url: legacyUrl, attachmentId: null }] : []
  }, [stagedGallery])

  const refreshGalleryCells = useCallback(() => {
    gridApiRef.current?.refreshCells({ columns: ['imageUrl'], force: true })
  }, [])

  const applyGalleryResult = useCallback((rowId: string, response: GalleryMutationResponse) => {
    updateRows((current) => current.map((row) => row.id === rowId ? applyGalleryResponseToRow(row, response) : row))
    const currentSession = sessionRef.current
    if (currentSession) setSession(applyGalleryResponseToSession(currentSession, rowId, response))
    refreshGalleryCells()
  }, [refreshGalleryCells, setSession, updateRows])

  const updatePendingItem = useCallback((rowId: string, itemId: string, patch: Partial<PendingGalleryFile>) => {
    setPendingGallery((current) => {
      const next = new Map(current)
      next.set(rowId, (next.get(rowId) ?? []).map((item) => item.id === itemId ? { ...item, ...patch } : item))
      return next
    })
  }, [setPendingGallery])

  const removePendingItem = useCallback((rowId: string, itemId: string) => {
    const target = (pendingGalleryRef.current.get(rowId) ?? []).find((item) => item.id === itemId)
    if (target) URL.revokeObjectURL(target.previewUrl)
    setPendingGallery((current) => {
      const next = new Map(current)
      next.set(rowId, (next.get(rowId) ?? []).filter((item) => item.id !== itemId))
      return next
    })
  }, [setPendingGallery])

  const applyDraftGalleryMutation = useCallback((rowId: string, mutation: GalleryMutationPayload) => {
    const discard = (uploadId: string) => { void discardGalleryUpload(uploadId).catch(() => undefined) }
    if (mutation.action === 'CLEAR') {
      for (const image of stagedGalleryRef.current.get(rowId) ?? []) discard(image.uploadId)
      setStagedGallery((current) => new Map(current).set(rowId, []))
      return
    }
    if (mutation.action === 'REMOVE') {
      const target = (stagedGalleryRef.current.get(rowId) ?? []).find((image) => image.key === mutation.key)
      if (target) discard(target.uploadId)
      setStagedGallery((current) => new Map(current).set(rowId, (current.get(rowId) ?? []).filter((image) => image.key !== mutation.key)))
      return
    }
    if (mutation.action === 'REORDER') {
      setStagedGallery((current) => {
        const items = current.get(rowId) ?? []
        const byKey = new Map(items.map((image) => [image.key, image]))
        const reordered = mutation.keys.map((key) => byKey.get(key)).filter((image): image is StagedDraftImage => Boolean(image))
        return new Map(current).set(rowId, reordered.length === items.length ? reordered : items)
      })
      return
    }
    // APPEND from the browser always goes through an owned staged upload.
  }, [setStagedGallery])

  const recoverGalleryConflict = useCallback(async (rowId: string, intent?: GalleryMutationPayload) => {
    const generation = sessionGenerationRef.current
    const sessionRole = roleRef.current
    const recovered = await recoverGalleryRow(() => getInventoryWorkbook({ categories: 'all' }), () => {
      assertCurrentSession(generation, sessionRole)
      const row = rowsRef.current.find((candidate) => candidate.id === rowId)
      const currentSession = sessionRef.current
      if (!row || !currentSession) throw new Error('This product is no longer available. Reload before trying again.')
      return { session: currentSession, row }
    }, intent)
    setSession(recovered.session)
    updateRows((current) => current.map((candidate) => candidate.id === rowId ? recovered.row : candidate))
    if (intent) setGalleryConflictIntents((current) => new Map(current).set(rowId, intent))
    toast.info('Latest gallery loaded. Your unsaved inventory edits are retained. Review the gallery before retrying.')
    refreshGalleryCells()
  }, [assertCurrentSession, refreshGalleryCells, setSession, updateRows])

  const runGalleryMutation = useCallback(async (rowId: string, mutation: GalleryMutationPayload) => {
    const row = rowsRef.current.find((candidate) => candidate.id === rowId)
    if (!row || busyRef.current || !acquireGalleryRow(rowId)) return
    const generation = sessionGenerationRef.current
    const sessionRole = roleRef.current
    try {
      if (row.kind === 'draft') {
        applyDraftGalleryMutation(rowId, mutation)
        return
      }
      if (!row.rowToken) return
      const result = await galleryMutation.mutateAsync({
        rowToken: row.rowToken,
        expectedRevision: getRowGallery(row)?.revision ?? 0,
        mutation,
      })
      assertCurrentSession(generation, sessionRole)
      applyGalleryResult(rowId, result)
      setGalleryConflictIntents((current) => { const next = new Map(current); next.delete(rowId); return next })
    } catch (error) {
      if (sessionGenerationRef.current === generation && useAuthStore.getState().role === sessionRole) {
        if (isAxiosError(error) && error.response?.data?.code === 'GALLERY_REVISION_CONFLICT') {
          await recoverGalleryConflict(rowId, mutation).catch((failure) => toast.error(getErrorMessage(failure, { context: 'load' })))
        } else toast.error(getErrorMessage(error, { context: 'update' }))
      }
    } finally {
      releaseGalleryRow(rowId, generation)
      refreshGalleryCells()
    }
  }, [acquireGalleryRow, applyDraftGalleryMutation, applyGalleryResult, assertCurrentSession, galleryMutation, recoverGalleryConflict, refreshGalleryCells, releaseGalleryRow])

  const uploadGalleryEntries = useCallback(async (rowId: string, entries: readonly PendingGalleryFile[]) => {
    if (!acquireGalleryRow(rowId)) return
    const generation = sessionGenerationRef.current
    const sessionRole = roleRef.current
    try { for (const entry of entries) {
      if (sessionGenerationRef.current !== generation) return
      updatePendingItem(rowId, entry.id, { state: 'uploading', message: undefined })
      const row = rowsRef.current.find((candidate) => candidate.id === rowId)
      if (!row) return
      try {
        if (!actorRef.current) throw new Error('Sign in before uploading images.')
        const operation = await prepareGalleryUploadOperation(entry.file, actorRef.current, entry.operationId ?? entry.id, localStorage)
        updatePendingItem(rowId, entry.id, { operationId: operation.id })
        assertCurrentSession(generation, sessionRole)
        const result = await galleryUploadMutation.mutateAsync(
          row.kind === 'draft'
            ? { image: entry.file, clientOperationId: operation.id }
            : { image: entry.file, clientOperationId: operation.id, rowToken: row.rowToken, expectedRevision: getRowGallery(row)?.revision ?? 0 },
        )
        localStorage.removeItem(operation.key)
        if (sessionGenerationRef.current !== generation || useAuthStore.getState().role !== sessionRole || actorRef.current !== useAuthStore.getState().user?.id || !rowsRef.current.some((candidate) => candidate.id === rowId)) {
          void discardGalleryUpload(result.upload.uploadId).catch(() => undefined)
          return
        }
        assertCurrentSession(generation, sessionRole)
        if (row.kind === 'draft') {
          const staged: StagedDraftImage = {
            uploadId: result.upload.uploadId,
            attachmentId: result.upload.attachmentId,
            imageUrl: result.upload.imageUrl,
            key: `s:${result.upload.uploadId}`,
          }
          setStagedGallery((current) => {
            const next = new Map(current)
            next.set(rowId, [...(next.get(rowId) ?? []), staged])
            return next
          })
          removePendingItem(rowId, entry.id)
        } else if (result.linked && result.gallery && result.rowToken && result.updatedAt) {
          applyGalleryResult(rowId, {
            productId: result.gallery.productId,
            rowToken: result.rowToken,
            updatedAt: result.updatedAt,
            changed: true,
            gallery: result.gallery,
          })
          removePendingItem(rowId, entry.id)
        } else {
          // Media uploaded: keep its durable reference so retry links, never re-uploads.
          updatePendingItem(rowId, entry.id, {
            state: 'failed',
            uploadId: result.upload.uploadId,
            attachmentId: result.upload.attachmentId,
            message: result.error?.message ?? 'The image uploaded but could not be linked. Retry the link.',
          })
          if (result.error?.code === 'GALLERY_REVISION_CONFLICT') await recoverGalleryConflict(rowId)
        }
      } catch (error) {
        if (sessionGenerationRef.current !== generation || useAuthStore.getState().role !== sessionRole) return
        updatePendingItem(rowId, entry.id, { state: 'failed', message: getErrorMessage(error, { context: 'update' }) })
      }
    } } finally { releaseGalleryRow(rowId, generation) }
  }, [acquireGalleryRow, applyGalleryResult, assertCurrentSession, galleryUploadMutation, recoverGalleryConflict, releaseGalleryRow, removePendingItem, setStagedGallery, updatePendingItem])

  const addGalleryFiles = useCallback((rowId: string, files: readonly File[]) => {
    const row = rowsRef.current.find((candidate) => candidate.id === rowId)
    if (!row || busyRef.current || galleryBusyRef.current.has(rowId)) return
    const pending = pendingGalleryRef.current.get(rowId) ?? []
    const existingCount = row.kind === 'draft' ? stagedGalleryRef.current.get(rowId)?.length ?? 0 : getRowGalleryImages(row).length
    let capacity = Math.max(0, MAX_GALLERY_IMAGES - existingCount - pending.length)
    const created: PendingGalleryFile[] = []
    for (const file of files) {
      const error = galleryFileError(file)
      if (error || capacity <= 0) {
        toast.error(error ?? `A product can have at most ${MAX_GALLERY_IMAGES} images, including pending files.`)
        continue
      }
      capacity -= 1
      created.push({
        id: crypto.randomUUID(),
        file,
        previewUrl: URL.createObjectURL(file),
        state: 'queued',
      })
    }
    setPendingGallery((current) => {
      const next = new Map(current)
      next.set(rowId, [...(next.get(rowId) ?? []), ...created])
      return next
    })
    void uploadGalleryEntries(rowId, created.filter((entry) => entry.state === 'queued'))
  }, [setPendingGallery, uploadGalleryEntries])

  const retryPendingGallery = useCallback(async (rowId: string, itemId: string) => {
    const row = rowsRef.current.find((candidate) => candidate.id === rowId)
    const item = (pendingGalleryRef.current.get(rowId) ?? []).find((candidate) => candidate.id === itemId)
    if (!row || !item || busyRef.current || galleryBusyRef.current.has(rowId)) return
    if (item.uploadId && row.kind === 'persisted') {
      if (!acquireGalleryRow(rowId)) return
      const generation = sessionGenerationRef.current
      const sessionRole = roleRef.current
      try {
        const result = await galleryLinkMutation.mutateAsync({
          rowToken: row.rowToken ?? '',
          expectedRevision: getRowGallery(row)?.revision ?? 0,
          uploadIds: [item.uploadId],
        })
        assertCurrentSession(generation, sessionRole)
        applyGalleryResult(rowId, result)
        removePendingItem(rowId, itemId)
      } catch (error) {
        if (sessionGenerationRef.current === generation && useAuthStore.getState().role === sessionRole) {
          updatePendingItem(rowId, itemId, { state: 'failed', message: getErrorMessage(error, { context: 'update' }) })
          if (isAxiosError(error) && error.response?.data?.code === 'GALLERY_REVISION_CONFLICT') await recoverGalleryConflict(rowId).catch((failure) => toast.error(getErrorMessage(failure, { context: 'load' })))
        }
      } finally { releaseGalleryRow(rowId, generation) }
      return
    }
    updatePendingItem(rowId, itemId, { state: 'queued', message: undefined })
    await uploadGalleryEntries(rowId, [{ ...item, state: 'queued' }])
  }, [acquireGalleryRow, applyGalleryResult, assertCurrentSession, galleryLinkMutation, recoverGalleryConflict, releaseGalleryRow, removePendingItem, updatePendingItem, uploadGalleryEntries])

  const removePendingGallery = useCallback((rowId: string, itemId: string) => {
    if (galleryBusyRef.current.has(rowId)) return
    const item = (pendingGalleryRef.current.get(rowId) ?? []).find((candidate) => candidate.id === itemId)
    if (item) void discardGalleryUpload(item.uploadId ?? item.operationId ?? item.id).catch(() => undefined)
    removePendingItem(rowId, itemId)
  }, [removePendingItem])

  const retrySelectedGallerySync = useCallback(async () => {
    const rowId = gallerySelection?.rowId
    const row = rowId ? rowsRef.current.find((candidate) => candidate.id === rowId) : undefined
    if (!row?.rowToken || !acquireGalleryRow(row.id)) return
    const generation = sessionGenerationRef.current
    const sessionRole = roleRef.current
    try {
      const result = await gallerySyncMutation.mutateAsync(row.rowToken)
      assertCurrentSession(generation, sessionRole)
      applyGalleryResult(row.id, result)
    } catch (error) {
      if (sessionGenerationRef.current === generation && useAuthStore.getState().role === sessionRole) {
        toast.error(getErrorMessage(error, { context: 'update' }))
      }
    } finally { releaseGalleryRow(row.id, generation) }
  }, [acquireGalleryRow, applyGalleryResult, assertCurrentSession, gallerySelection?.rowId, gallerySyncMutation, releaseGalleryRow])

  const saveDelta = useCallback(async (mode: 'manual' | 'autosave') => {
    const generation = sessionGenerationRef.current
    const sessionRole = roleRef.current
    const currentSession = sessionRef.current
    if (!currentSession || !query.data || conflict && mode === 'autosave') return null
    if (validationErrorsRef.current.size > 0) throw new Error('Fix the highlighted validation errors before saving.')
    if (mode === 'autosave' && (hasStagedImages || gallerySelection || galleryBusyRef.current.size > 0)) return null
    const changes = buildDirtyChanges(rowsRef.current, currentSession)
    if (changes.length === 0) return null
    if (changes.length > MAX_CHANGED_ROWS) throw new Error(`Save contains ${changes.length} changed rows. Save up to ${MAX_CHANGED_ROWS} rows at a time; no rows were dropped.`)
    const result = await saveMutation.mutateAsync({ workbookId: query.data.workbook.id, workbookGeneratedAt: query.data.metadata.generatedAt, clientMutationId: `inventory-${Date.now()}-${Math.random().toString(36).slice(2)}`, saveMode: mode, changes })
    assertCurrentSession(generation, sessionRole)
    const reconciled = reconcileSaveResponse(currentSession, changes, result)
    setSession(reconciled.session)
    setRows((current) => current.map((row) => {
      const base = reconciled.session.baseline.get(row.id)
      if (base && reconciled.acknowledgedIds.has(row.id)) {
        const saved = result.rows.find((item) => getSessionRowId(item.sheetId, item.rowIndex) === row.id)
        return { ...row, ...(saved?.gallery ? { gallery: saved.gallery, imageUrl: saved.imageUrl ?? null } : {}), rowToken: base.rowToken, baseUpdatedAt: base.baseUpdatedAt, updatedAt: base.baseUpdatedAt, error: undefined }
      }
      const failed = result.rows.find((item) => getSessionRowId(item.sheetId, item.rowIndex) === row.id && (item.status === 'failed' || item.status === 'conflict'))
      return failed ? { ...row, error: failed.message ?? failed.code ?? failed.status } : row
    }))
      for (const id of reconciled.acknowledgedIds) {
        historyRef.current = { undo: historyRef.current.undo.filter((entry) => entry.rowId !== id), redo: historyRef.current.redo.filter((entry) => entry.rowId !== id) }
      }
      historyRef.current = { undo: historyRef.current.undo.filter((entry) => !reconciled.acknowledgedIds.has(entry.rowId)), redo: historyRef.current.redo.filter((entry) => !reconciled.acknowledgedIds.has(entry.rowId)) }
      setConflict(result.summary.conflictedRows > 0)
      setSaveResult(result)
      setSaveError(result.summary.failedRows || result.summary.conflictedRows ? 'Some rows need attention. Failed and conflicted edits remain in the grid.' : null)
      return result
  }, [assertCurrentSession, conflict, gallerySelection, hasStagedImages, query.data, saveMutation, setRows, setSession])

  const saveDrafts = useCallback(async () => {
    if (!sessionRef.current) return
    const generation = sessionGenerationRef.current
    const sessionRole = roleRef.current
    const results: Array<{ id: string; message: string; ok: boolean }> = []
    for (const row of rowsRef.current.filter((candidate) => candidate.kind === 'draft' && draftStates.get(candidate.id) !== 'created')) {
      if (draftStates.get(row.id) === 'created') continue
      setDraftStates((current) => new Map(current).set(row.id, 'creating'))
      const draftSheet = sessionRef.current.sheets.find((sheet) => sheet.sheetId === row.sheetId)
      if (!draftSheet) {
        results.push({ id: row.id, message: 'The draft category is no longer available.', ok: false })
        setDraftStates((current) => new Map(current).set(row.id, 'failed'))
        continue
      }
      const bodyResult = buildDraftBody(row, draftSheet.columns)
      if ('error' in bodyResult) {
        results.push({ id: row.id, message: bodyResult.error, ok: false })
        setDraftStates((current) => new Map(current).set(row.id, 'failed'))
        updateRows((current) => current.map((candidate) => candidate.id === row.id ? { ...candidate, error: bodyResult.error } : candidate))
        continue
      }
      try {
        if ((pendingGalleryRef.current.get(row.id)?.length ?? 0) > 0 || galleryBusyRef.current.has(row.id)) throw new Error('Finish or remove this draft’s pending images before creating the product.')
        await createMutation.mutateAsync({
          category: row.categoryId,
          body: {
            ...(bodyResult.body as CreateInventoryGridProductBody),
            clientMutationId: row.id,
            ...(stagedGalleryRef.current.get(row.id)?.length
              ? { stagedUploadIds: (stagedGalleryRef.current.get(row.id) ?? []).map((image) => image.uploadId) }
              : {}),
          },
        })
        assertCurrentSession(generation, sessionRole)
        results.push({ id: row.id, message: 'Created', ok: true })
        setStagedGallery((current) => {
          const next = new Map(current)
          next.delete(row.id)
          return next
        })
        setDraftStates((current) => new Map(current).set(row.id, 'created'))
        historyRef.current = { undo: historyRef.current.undo.filter((entry) => entry.rowId !== row.id), redo: historyRef.current.redo.filter((entry) => entry.rowId !== row.id) }
      } catch (error) {
        assertCurrentSession(generation, sessionRole)
        const message = getErrorMessage(error, { context: 'create' })
        results.push({ id: row.id, message, ok: false })
        setDraftStates((current) => new Map(current).set(row.id, 'failed'))
        updateRows((current) => current.map((candidate) => candidate.id === row.id ? { ...candidate, error: message } : candidate))
      }
    }
    setDraftResults(results)
    return results
  }, [assertCurrentSession, createMutation, draftStates, setStagedGallery, updateRows])

  const reloadCleanSession = useCallback(async (discard = false) => {
    const assertReloadSafe = () => assertGalleryReloadSafe(pendingGalleryRef.current, galleryBusyRef.current.size, discard)
    assertReloadSafe()
    const generation = sessionGenerationRef.current
    const latest = await getInventoryWorkbook({ categories: 'all' })
    assertCurrentSession(generation, role)
    assertReloadSafe()
    clearGalleryWork()
    clearStoredGridDraft()
    setStaleGridChanges([])
    setOrphanedGridDrafts([])
    setRestoredGridWork(false)
    queryClient.setQueryData(inventoryWorkbookQueryKeys.workbook(role), latest)
    initializeSession(latest, false)
    setNeedsRefresh(false)
    setRefreshError(null)
    setGallerySelection(null)
    setArchiveTarget(null)
    setCategoryDialogOpen(false)
    setColumnPickerOpen(false)
    setManageColumnsOpen(false)
    setHiddenCategoriesOpen(false)
    setHiddenCategoriesError(null)
    setIsEditing(false)
  }, [assertCurrentSession, clearGalleryWork, clearStoredGridDraft, initializeSession, queryClient, role])

  const handleSave = useCallback(async () => {
    if (busyRef.current) return
    if (staleGridChanges.length || orphanedGridDrafts.length) {
      setSaveError('Review retained work based on unavailable or changed inventory before saving. Reapply safe edits or discard and reload.')
      return
    }
    const generation = sessionGenerationRef.current
    const sessionRole = roleRef.current
    gridApiRef.current?.stopEditing()
    committingEditorRef.current = true
    setBusy(true)
    setSaveError(null)
    try {
      // AG Grid delivers edit requests in the next task; capture them before saving or reloading.
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0))
      committingEditorRef.current = false
      assertCurrentSession(generation, sessionRole)
      if (validationErrorsRef.current.size > 0) {
        setSaveError('Fix the highlighted validation errors before saving.')
        return
      }
      if (galleryBusyRef.current.size || [...pendingGalleryRef.current.values()].flat().some((item) => item.state === 'queued' || item.state === 'uploading')) {
        setSaveError('Wait for queued image work to finish before saving. Your inventory edits are retained.')
        return
      }
      const result = await saveDelta('manual')
      const drafts = await saveDrafts()
      const unresolved = drafts?.some((item) => !item.ok) ?? false
      const hasUnlinkedGalleryWork = hasPendingGalleryWork(pendingGalleryRef.current) || galleryBusyRef.current.size > 0
      if (!unresolved && !hasUnlinkedGalleryWork && (!result || (result.summary.failedRows === 0 && result.summary.conflictedRows === 0))) {
        await reloadCleanSession()
        setSaveResult(result)
      }
    } catch (error) {
      setSaveError(getErrorMessage(error, { context: 'update' }))
    } finally {
      committingEditorRef.current = false
      setBusy(false)
    }
  }, [assertCurrentSession, orphanedGridDrafts.length, reloadCleanSession, saveDelta, saveDrafts, setBusy, staleGridChanges.length])

  useEffect(() => {
    if (!autosaveEnabled || restoredGridWork || isSaving || isEditing || dirtyChanges.length === 0 || hasStagedImages || conflict || gallerySelection || validationErrors.size > 0) return
    const timer = window.setTimeout(() => {
      if (busyRef.current || validationErrorsRef.current.size > 0) return
      setBusy(true)
      void saveDelta('autosave').catch((error) => setSaveError(getErrorMessage(error, { context: 'update' }))).finally(() => setBusy(false))
    }, AUTOSAVE_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [autosaveEnabled, conflict, dirtyChanges.length, gallerySelection, hasStagedImages, isEditing, isSaving, restoredGridWork, saveDelta, setBusy, validationErrors.size])

  const handleArchive = useCallback(async () => {
    const target = rowsRef.current.find((row) => row.id === archiveTarget?.id)
    if (!target?.rowToken || hasPendingChanges || busyRef.current) return
    const generation = sessionGenerationRef.current
    const sessionRole = roleRef.current
    setBusy(true)
    try {
      await archiveMutation.mutateAsync({ rowToken: target.rowToken })
      assertCurrentSession(generation, sessionRole)
      setArchiveTarget(null)
      await reloadCleanSession()
    } catch (error) {
      setSaveError(getErrorMessage(error, { context: 'update' }))
    } finally { setBusy(false) }
  }, [archiveMutation, archiveTarget, assertCurrentSession, hasPendingChanges, reloadCleanSession, setBusy])

  const refreshSafely = useCallback(async () => {
    if (hasLocalWork || hasOpenDialog || busyRef.current) { setNeedsRefresh(true); return }
    setBusy(true)
    try { await reloadCleanSession() } catch (error) { setRefreshError(getErrorMessage(error, { context: 'load' })) }
    finally { setBusy(false) }
  }, [hasLocalWork, hasOpenDialog, reloadCleanSession, setBusy])

  const autoRefreshAttemptedRef = useRef(false)
  useEffect(() => {
    if (!workbookNeedsRefresh) { autoRefreshAttemptedRef.current = false; return }
    if (!session || hasLocalWork || hasOpenDialog || isSaving || autoRefreshAttemptedRef.current) return
    autoRefreshAttemptedRef.current = true
    void refreshSafely()
  }, [hasLocalWork, hasOpenDialog, isSaving, refreshSafely, session, workbookNeedsRefresh])

  const handleRefresh = useCallback(() => {
    if (refreshMode === 'confirm-discard') setRefreshConfirmOpen(true)
    else if (refreshMode === 'refresh') void refreshSafely()
  }, [refreshMode, refreshSafely])

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return
      if (hasLocalWork || hasOpenDialog || isSaving) setNeedsRefresh(true)
      else void refreshSafely()
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [hasLocalWork, hasOpenDialog, isSaving, refreshSafely])

  const handleFullscreen = useCallback(async () => {
    if (!gridCardRef.current) return
    try {
      setFullscreenError(null)
      if (document.fullscreenElement) await document.exitFullscreen()
      else await gridCardRef.current.requestFullscreen()
    } catch { setFullscreenError('Fullscreen was blocked by the browser. Allow fullscreen and try again.') }
  }, [])

  useEffect(() => {
    const listener = () => setIsFullscreen(document.fullscreenElement === gridCardRef.current)
    document.addEventListener('fullscreenchange', listener)
    return () => document.removeEventListener('fullscreenchange', listener)
  }, [])

  useEffect(() => {
    const data = runtime.data
    if (!data) return
    const previous = runtimeWorkbookStateRef.current
    runtimeWorkbookStateRef.current = data
    if (previous && shouldRefreshInventoryWorkbook(previous, data)) setNeedsRefresh(true)
  }, [runtime.data])

  const openSharedColumns = () => { if (!columnDraft.started) setColumnDraft({ started: true, values: runtime.data?.general.inventoryWorkbookColumns ?? [] }); setColumnPickerOpen(true) }
  const saveColumns = async () => {
    if (!runtime.data || busyRef.current) return
    const generation = sessionGenerationRef.current
    const sessionRole = roleRef.current
    try {
      await updateSettingsMutation.mutateAsync({ section: 'general', payload: { version: runtime.data.version, values: { inventoryWorkbookColumns: selectedColumns }, acknowledgeImpact: false } })
      assertCurrentSession(generation, sessionRole)
      setColumnPickerOpen(false)
      clearColumnDraft()
      setNeedsRefresh(true)
      toast.success('Workbook columns saved for all users.')
    } catch (error) { toast.error(getErrorMessage(error, { context: 'update' })) }
  }
  const updateHiddenCategoryIds = async (nextIds: string[], message: string) => {
    if (!runtime.data || updateSettingsMutation.isPending || busyRef.current) return
    const generation = sessionGenerationRef.current
    const sessionRole = roleRef.current
    setHiddenCategoriesError(null)
    try {
      const saved = await updateSettingsMutation.mutateAsync({ section: 'general', payload: { version: runtime.data.version, values: { inventoryHiddenCategoryIds: nextIds }, acknowledgeImpact: false } })
      assertCurrentSession(generation, sessionRole)
      queryClient.setQueryData(settingsQueryKeys.runtime, (current: RuntimeSettings | undefined) => applyRuntimeSettingsUpdate(current, saved))
      toast.success(message)
    } catch (error) {
      const errorMessage = getErrorMessage(error, { context: 'update' })
      setHiddenCategoriesError(errorMessage)
      toast.error(errorMessage)
      if (isAxiosError(error) && error.response?.data?.code === 'SETTINGS_CONFLICT') void queryClient.invalidateQueries({ queryKey: settingsQueryKeys.runtime })
    }
  }
  const hideActiveCategory = async () => {
    if (!activeSheet || !canHideActiveCategory || hasLocalWork || updateSettingsMutation.isPending) return
    await updateHiddenCategoryIds(setCategoryHidden(hiddenCategoryIds, activeSheet.categoryId, true), `${activeSheet.categoryName} is hidden for everyone.`)
  }
  const restoreHiddenCategory = async (categoryId: string) => {
    if (!canManageHiddenCategories || updateSettingsMutation.isPending) return
    const item = hiddenCategoryItems.find((candidate) => candidate.id === categoryId)
    await updateHiddenCategoryIds(setCategoryHidden(hiddenCategoryIds, categoryId, false), `${item?.name ?? categoryId} restored for everyone.`)
  }
  const createCategory = async (event: FormEvent) => {
    event.preventDefault()
    if (!categoryName.trim() || hasPendingChanges || busyRef.current) return
    const generation = sessionGenerationRef.current
    const sessionRole = roleRef.current
    setBusy(true)
    try {
      await createCategoryMutation.mutateAsync({ name: categoryName.trim(), ...(categoryDescription.trim() ? { description: categoryDescription.trim() } : {}) })
      assertCurrentSession(generation, sessionRole)
      setCategoryDialogOpen(false); clearCategoryDraft(); await reloadCleanSession()
    } catch (error) { setSaveError(getErrorMessage(error, { context: 'create' })) }
    finally { setBusy(false) }
  }

  const handleGalleryClick = useCallback((row: InventoryGridRow, imageKey?: string) => {
    if (busyRef.current || isSaving) return
    setGallerySelection({ rowId: row.id, ...(imageKey ? { imageKey } : {}) })
  }, [isSaving])
  const selectedGalleryRow = gallerySelection ? rows.find((row) => row.id === gallerySelection.rowId) ?? null : null
  const selectedGalleryImages = useMemo(() => selectedGalleryRow ? getGalleryItems(selectedGalleryRow) : [], [getGalleryItems, selectedGalleryRow])
  const selectedGalleryPending = gallerySelection ? pendingGallery.get(gallerySelection.rowId) ?? [] : []
  const selectedGalleryState = selectedGalleryRow ? getRowGallery(selectedGalleryRow) : null
  const selectedGalleryConflict = selectedGalleryRow ? galleryConflictIntents.get(selectedGalleryRow.id) : undefined
  const canReapplySelectedGalleryIntent = Boolean(selectedGalleryConflict && canReapplyGalleryIntent(selectedGalleryConflict, selectedGalleryImages))
  const isGalleryRowBusy = useCallback((row: InventoryGridRow) => galleryBusyRows.has(row.id), [galleryBusyRows])
  const galleryCanEdit = selectedGalleryRow !== null && !isSaving && !galleryBusyRows.has(selectedGalleryRow.id) && (selectedGalleryRow.kind === 'draft' || draftStates.get(selectedGalleryRow.id) !== 'created')
  const moveSelectedGalleryImage = useCallback((key: string, direction: -1 | 1) => {
    if (!gallerySelection) return
    const keys = moveGalleryImageKeys(selectedGalleryImages, key, direction)
    if (keys) void runGalleryMutation(gallerySelection.rowId, { action: 'REORDER', keys })
  }, [gallerySelection, runGalleryMutation, selectedGalleryImages])
  const makeSelectedGalleryMain = useCallback((key: string) => {
    if (!gallerySelection) return
    const keys = makeGalleryImageMainKeys(selectedGalleryImages, key)
    if (keys) void runGalleryMutation(gallerySelection.rowId, { action: 'REORDER', keys })
  }, [gallerySelection, runGalleryMutation, selectedGalleryImages])
  const removeSelectedGalleryImage = useCallback((key: string) => {
    if (gallerySelection) void runGalleryMutation(gallerySelection.rowId, { action: 'REMOVE', key })
  }, [gallerySelection, runGalleryMutation])
  const clearSelectedGallery = useCallback(() => {
    if (gallerySelection) void runGalleryMutation(gallerySelection.rowId, { action: 'CLEAR' })
  }, [gallerySelection, runGalleryMutation])
  const isRowEditable = useCallback((row: InventoryGridRow) => !isSaving && (row.kind === 'persisted' || draftStates.get(row.id) !== 'created'), [draftStates, isSaving])
  const discardDraft = useCallback((draft: InventoryGridRow) => {
    if (busyRef.current || galleryBusyRef.current.has(draft.id) || draft.kind !== 'draft' || draftStates.get(draft.id) === 'created') return
    for (const image of stagedGalleryRef.current.get(draft.id) ?? []) {
      void discardGalleryUpload(image.uploadId).catch(() => undefined)
    }
    for (const item of pendingGalleryRef.current.get(draft.id) ?? []) {
      URL.revokeObjectURL(item.previewUrl)
      void discardGalleryUpload(item.uploadId ?? item.operationId ?? item.id).catch(() => undefined)
    }
    setStagedGallery((current) => { const next = new Map(current); next.delete(draft.id); return next })
    setPendingGallery((current) => { const next = new Map(current); next.delete(draft.id); return next })
    if (gallerySelection?.rowId === draft.id) setGallerySelection(null)
    updateRows((current) => current.filter((row) => row.id !== draft.id))
    setDraftStates((current) => { const next = new Map(current); next.delete(draft.id); return next })
    setValidationErrors((current) => new Map([...current].filter(([key]) => !key.startsWith(`${draft.id}:`))))
    setDraftResults((current) => current.filter((result) => result.id !== draft.id))
    historyRef.current = { undo: historyRef.current.undo.filter((entry) => entry.rowId !== draft.id), redo: historyRef.current.redo.filter((entry) => entry.rowId !== draft.id) }
  }, [draftStates, gallerySelection?.rowId, setPendingGallery, setStagedGallery, setValidationErrors, updateRows])
  const changeProductSearch = (value: string) => {
    if (busyRef.current) return
    gridApiRef.current?.stopEditing()
    gridApiRef.current?.deselectAll()
    setSelectedRowId(null)
    setProductSearch(value)
  }
  const selectSheet = (sheetId: string) => {
    gridApiRef.current?.stopEditing()
    gridApiRef.current?.deselectAll()
    setSelectedRowId(null)
    setActiveSheetId(sheetId)
  }

  useEffect(() => {
    if ((gallerySelection || archiveTarget || categoryDialogOpen || columnPickerOpen || manageColumnsOpen || hiddenCategoriesOpen) && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => setFullscreenError('Exit fullscreen to use the editing dialog.'))
    }
  }, [archiveTarget, categoryDialogOpen, columnPickerOpen, gallerySelection, hiddenCategoriesOpen, manageColumnsOpen])

  if (query.isLoading) return <section className="space-y-6"><PageHeader title="Inventory Grid" subtitle="Edit inventory values, then save validated changes." /><LoadingState /></section>
  if (query.isError) return <section className="space-y-6"><PageHeader title="Inventory Grid" subtitle="Edit inventory values, then save validated changes." /><ErrorState error={query.error} retrying={query.isFetching} onRetry={() => void query.refetch()} /></section>
  if (!session || roleRef.current !== role || actorRef.current !== actorId) return <LoadingState />
  const statusText = isSaving ? 'Saving' : conflict ? 'Conflict' : saveError ? 'Save failed' : hasLocalWork ? 'Unsaved' : workbookNeedsRefresh ? 'Out of date' : 'Saved'
  const saveLabel = isSaving ? 'Saving...' : hasLocalWork ? `Save${dirtyChanges.length ? ` ${dirtyChanges.length} row${dirtyChanges.length === 1 ? '' : 's'}` : ''}` : 'Saved'

  const gridActions = <div className="flex flex-wrap gap-2 border-b border-border px-4 py-2">
    <Button className="inventory-grid-primary" disabled={!activeSheet || isSaving || hasLocalWork && conflict} onClick={addDraft}><Plus className="size-4" />Add product</Button>
    {activeSheet ? <InventoryColumnManager columns={availableColumns} layout={columnLayout} open={manageColumnsOpen} storageAvailable={columnStorageAvailable} disabled={isSaving} onOpenChange={setManageColumnsOpen} onChange={handleColumnLayoutChange} onReset={resetColumnLayout} /> : null}
    {hasAdminPowers(role) ? <Button variant="secondary" className="inventory-grid-create" onClick={openSharedColumns} disabled={hasLocalWork || isSaving}><Columns3 className="size-4" />Add shared fields</Button> : null}
    <Button variant="secondary" className="inventory-grid-danger" disabled={!selectedRowId || isSaving || hasLocalWork} onClick={() => { const selected = rows.find((row) => row.id === selectedRowId); if (selected?.rowToken) { setSaveError(null); setArchiveTarget(selected) } }}><Trash2 className="size-4" />Archive selected</Button>
    {hasAdminPowers(role) ? <Button variant="secondary" className="inventory-grid-create" onClick={() => setCategoryDialogOpen(true)} disabled={hasLocalWork || isSaving}>Create category</Button> : null}
    {canManageHiddenCategories && activeSheet ? <Button variant="secondary" onClick={() => void hideActiveCategory()} disabled={!runtime.data || !canHideActiveCategory || hasLocalWork || isSaving || updateSettingsMutation.isPending} title={canHideActiveCategory ? 'Hide this category from the Inventory Grid for everyone' : 'Only categories with no active products can be hidden'}><EyeOff className="size-4" />Hide category</Button> : null}
    <Button variant="secondary" onClick={() => { setHiddenCategoriesError(null); setHiddenCategoriesOpen(true) }} disabled={isSaving}><EyeOff className="size-4" />Hidden categories{hiddenCategoryItems.length ? ` (${hiddenCategoryItems.length})` : ''}</Button>
    {isFullscreen ? <><Button variant="secondary" disabled={isSaving || refreshMode === 'disabled'} onClick={handleRefresh}>Refresh</Button><Button className="inventory-grid-primary" disabled={!hasLocalWork || isSaving} onClick={() => void handleSave()}>{saveLabel}</Button></> : null}
  </div>

  return <section className="min-w-0 space-y-6">
    <PageHeader title="Inventory Grid" subtitle="Edit inventory values, then click Save. Changes are validated server-side before updating stock." action={<div className="flex flex-wrap items-center gap-2">
      {hasAdminPowers(role) ? <Button variant="secondary" disabled={hasLocalWork || isSaving} onClick={() => navigate('/admin/inventory-import')}><Upload className="size-4" />Import Excel</Button> : null}
      <Button variant="secondary" disabled={isSaving || refreshMode === 'disabled'} onClick={handleRefresh}><RefreshCw className={cn('size-4', query.isFetching && 'animate-spin')} />{refreshMode === 'confirm-discard' ? 'Reload latest' : 'Refresh'}</Button>
      <Button className="inventory-grid-primary" disabled={!hasLocalWork || isSaving} onClick={() => void handleSave()}><Save className="size-4" />{saveLabel}</Button>
    </div>} />

    {workbookNeedsRefresh ? <div className="rounded-lg border border-warning/50 bg-pending-bg px-4 py-3 text-sm" role="status">{hasLocalWork ? 'New inventory data is available. Your edits, staged images, and drafts are retained.' : 'Inventory data may have changed elsewhere. Refresh to load the latest workbook.'}</div> : null}
    {staleGridChanges.length || orphanedGridDrafts.length ? <div className="space-y-3 rounded-lg border border-warning/50 bg-pending-bg px-4 py-3 text-sm" role="alert"><p>Some restored inventory work is based on an older workbook or a category that no longer exists. It was not silently applied. Review the retained values below; saving is paused until you reapply available edits or discard and reload.</p><details><summary className="cursor-pointer font-medium">Review retained work</summary><ul className="mt-2 space-y-1">{staleGridChanges.flatMap((change) => Object.entries(change.fields).map(([field, patch]) => <li key={`${change.sheetId}:${change.rowIndex}:${field}`}>{change.categoryId}, row {change.rowIndex + 1}, {field}: {String(patch?.oldValue ?? '—')} → {String(patch?.newValue ?? '—')}</li>))}{orphanedGridDrafts.map((draft) => <li key={draft.id}>Unavailable category {draft.categoryId}: {Object.entries(draft.values).map(([field, value]) => `${field}=${String(value ?? '—')}`).join(', ') || 'empty product draft'}</li>)}</ul></details><div className="flex flex-wrap gap-2">{staleGridChanges.length ? <Button type="button" variant="secondary" size="sm" onClick={reapplyRetainedChanges}>Reapply available edits as local changes</Button> : null}<Button type="button" variant="secondary" size="sm" onClick={() => setRefreshConfirmOpen(true)}>Discard retained work and reload</Button></div></div> : null}
    {restoredGridWork && !staleGridChanges.length && !orphanedGridDrafts.length ? <p className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-secondary" role="status">Restored inventory work is held locally. It will not autosave; click Save when you are ready.</p> : null}
    {refreshError ? <p className="rounded-lg border border-error/30 bg-error/5 px-3 py-2 text-sm text-error" role="alert">{refreshError}</p> : null}
    {saveError ? <p className="rounded-lg border border-error/30 bg-error/5 px-3 py-2 text-sm text-error" role="alert">{saveError}</p> : null}
    {saveResult ? <SaveSummary result={saveResult} /> : null}
    {validationErrors.size > 0 ? <ul role="alert" className="rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error">{[...validationErrors].map(([key, message]) => <li key={key}>{message}</li>)}</ul> : null}
    {draftResults.length > 0 ? <div className="rounded-xl border border-border bg-surface p-4 text-sm"><p className="font-semibold">New product results</p><ul className="mt-2 space-y-1">{draftResults.map((result) => <li key={result.id} className={result.ok ? 'text-verde-700' : 'text-red-700'}>{result.ok ? 'Created' : result.message}</li>)}</ul></div> : null}

    <ConfirmDialog open={refreshConfirmOpen} onOpenChange={setRefreshConfirmOpen} title="Reload the latest workbook?" description="This discards unsaved cell edits, staged image replacements, and draft products. Nothing will be saved first." variant="warning" confirmLabel="Discard and reload" isLoading={isSaving || query.isFetching} onConfirm={async () => {
      if (busyRef.current) return
      setBusy(true)
      try { await reloadCleanSession(true); setRefreshConfirmOpen(false) }
      catch (error) { setRefreshError(getErrorMessage(error, { context: 'load' })); throw error }
      finally { setBusy(false) }
    }} />
    <ConfirmDialog open={galleryConflictConfirm} onOpenChange={setGalleryConflictConfirm} title="Apply your gallery change to the latest images?" description={`The latest gallery contains ${selectedGalleryImages.length} images. Review them first. This applies your retained ${selectedGalleryConflict?.action.toLowerCase() ?? ''} request; it never deletes Media Library files.`} variant="warning" confirmLabel="Apply reviewed change" onConfirm={async () => {
      if (selectedGalleryRow && selectedGalleryConflict && canReapplySelectedGalleryIntent) await runGalleryMutation(selectedGalleryRow.id, selectedGalleryConflict)
      setGalleryConflictConfirm(false)
    }} />
    <Dialog open={Boolean(archiveTarget)} onOpenChange={(open) => !open && setArchiveTarget(null)}><DialogContent><DialogHeader><DialogTitle>Archive this product?</DialogTitle><DialogDescription>{archiveTarget ? `${archiveTarget.name || archiveTarget.sku || 'This product'} will no longer appear in the workbook. Stock and audit history remain available.` : ''}</DialogDescription></DialogHeader><form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void handleArchive() }}>{saveError ? <p role="alert" className="text-sm text-red-700">{saveError}</p> : null}<DialogFormActions isSubmitting={archiveMutation.isPending} submitLabel="Archive product" submittingLabel="Archiving..." onCancel={() => setArchiveTarget(null)} /></form></DialogContent></Dialog>
    <Dialog open={hiddenCategoriesOpen} onOpenChange={(open) => { setHiddenCategoriesOpen(open); if (!open) setHiddenCategoriesError(null) }}><DialogContent><DialogHeader><DialogTitle>Hidden categories</DialogTitle><DialogDescription>Hidden categories are removed from the Inventory Grid tabs for everyone while they have no active products. A hidden category containing products or unsaved drafts stays visible; Restore makes it visible again even when empty. Categories remain active elsewhere.</DialogDescription></DialogHeader>{hiddenCategoriesError ? <p role="alert" className="text-sm text-red-700">{hiddenCategoriesError}</p> : null}{hiddenCategoryItems.length === 0 ? <p className="text-sm text-text-secondary">No categories are hidden.</p> : <ul className="space-y-2">{hiddenCategoryItems.map((item) => <li key={item.id} className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border bg-background px-3 text-sm"><span className="min-w-0 break-words">{item.name}</span>{canManageHiddenCategories ? <Button type="button" variant="secondary" size="sm" disabled={updateSettingsMutation.isPending} onClick={() => void restoreHiddenCategory(item.id)}>Restore</Button> : <span className="text-xs text-text-secondary">View only</span>}</li>)}</ul>}{!canManageHiddenCategories ? <p className="text-sm text-text-secondary">Only Admins and Store Keepers can change hidden categories.</p> : null}</DialogContent></Dialog>
    <ProductGalleryDialog
      open={Boolean(selectedGalleryRow)}
      onOpenChange={(open) => { if (!open) setGallerySelection(null) }}
      productName={String(selectedGalleryRow?.name ?? '')}
      productSku={String(selectedGalleryRow?.sku ?? '')}
      images={selectedGalleryImages}
      initialImageKey={gallerySelection?.imageKey}
      pending={selectedGalleryPending}
      syncStatus={selectedGalleryState?.syncStatus}
      syncError={selectedGalleryState?.syncError}
      hydrationStatus={selectedGalleryState?.hydrationStatus}
      canEdit={galleryCanEdit}
      busy={Boolean(selectedGalleryRow && galleryBusyRows.has(selectedGalleryRow.id))}
      onAddFiles={(files) => { if (selectedGalleryRow) addGalleryFiles(selectedGalleryRow.id, files) }}
      onRetryPending={(itemId) => { if (selectedGalleryRow) void retryPendingGallery(selectedGalleryRow.id, itemId) }}
      onRemovePending={(itemId) => { if (selectedGalleryRow) removePendingGallery(selectedGalleryRow.id, itemId) }}
      onMove={moveSelectedGalleryImage}
      onMakeMain={makeSelectedGalleryMain}
      onRemove={removeSelectedGalleryImage}
      onClear={clearSelectedGallery}
      onRetrySync={() => void retrySelectedGallerySync()}
      conflictIntent={selectedGalleryConflict}
      onRetryConflict={canReapplySelectedGalleryIntent ? () => setGalleryConflictConfirm(true) : undefined}
      onDismissConflict={() => { if (selectedGalleryRow) setGalleryConflictIntents((current) => { const next = new Map(current); next.delete(selectedGalleryRow.id); return next }) }}
    />

    {hasAdminPowers(role) ? <Dialog open={columnPickerOpen} onOpenChange={closeColumnPicker}><DialogContent><DialogHeader><DialogTitle>Add shared fields</DialogTitle><DialogDescription>Choose optional Product fields made available to every Inventory Workbook user. Personal column layouts stay on each browser.</DialogDescription></DialogHeader><form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void saveColumns() }}><fieldset className="grid max-h-[55dvh] grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2" disabled={updateSettingsMutation.isPending}>{OPTIONAL_COLUMNS.map((column) => <label key={column.key} className="flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm"><input type="checkbox" checked={selectedColumns.includes(column.key)} onChange={(event) => setSelectedColumns((current) => event.target.checked ? [...current, column.key] : current.filter((key) => key !== column.key))} />{column.label}</label>)}</fieldset><DialogFormActions isSubmitting={updateSettingsMutation.isPending} submitLabel="Save shared fields" submittingLabel="Saving..." onCancel={() => closeColumnPicker(false)} /></form></DialogContent></Dialog> : null}
    {hasAdminPowers(role) ? <Dialog open={categoryDialogOpen} onOpenChange={closeCategoryDialog}><DialogContent><DialogHeader><DialogTitle>Create category</DialogTitle><DialogDescription>Add a local category and refresh the workbook to create its sheet.</DialogDescription></DialogHeader><form className="space-y-4" onSubmit={createCategory}><FormField htmlFor="inventory-category-name" label="Category name"><Input id="inventory-category-name" disabled={isSaving} value={categoryName} onChange={(event) => setCategoryName(event.target.value)} /></FormField><FormField htmlFor="inventory-category-description" label="Description" hint="Optional"><Input id="inventory-category-description" disabled={isSaving} value={categoryDescription} onChange={(event) => setCategoryDescription(event.target.value)} /></FormField>{saveError ? <p role="alert" className="text-sm text-red-700">{saveError}</p> : null}<DialogFormActions isSubmitting={createCategoryMutation.isPending} submitLabel="Create category" submittingLabel="Creating..." onCancel={() => closeCategoryDialog(false)} /></form></DialogContent></Dialog> : null}

    {activeSheet ? <div ref={gridCardRef} className="inventory-grid-workspace overflow-hidden rounded-xl border border-border bg-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0 flex-1 sm:flex-none"><h2 className="text-base font-semibold">{query.data?.workbook.name || 'Verde Inventory'}</h2><p role="status" aria-live="polite" className="text-sm text-text-secondary">{productCount} products · {visibleSheets.length} categories · {statusText}{dirtyCellCount ? ` · ${dirtyChanges.length} changed rows / ${dirtyCellCount} cells` : ''}{autosaveEnabled ? ' · autosave on' : ' · manual save'}</p></div>
        <div className="relative order-last w-full min-w-0 sm:order-none sm:ml-auto sm:w-80 sm:flex-1 sm:max-w-96">
          <label htmlFor="inventory-product-search" className="sr-only">Search products</label>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-secondary" aria-hidden="true" />
          <Input id="inventory-product-search" type="search" className={cn('pl-9 [&::-webkit-search-cancel-button]:appearance-none', productSearch && 'pr-9')} placeholder="Search product name or SKU…" value={productSearch} disabled={isSaving} aria-describedby="inventory-product-search-hint" onFocus={() => gridApiRef.current?.stopEditing()} onChange={(event) => changeProductSearch(event.target.value)} />
          {productSearch ? <button type="button" aria-label="Clear search" className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-text-secondary hover:text-text-primary focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:outline-none disabled:opacity-50" disabled={isSaving} onClick={() => changeProductSearch('')}><X className="size-4" aria-hidden="true" /></button> : null}
          <p id="inventory-product-search-hint" className="sr-only">Search all categories by name or SKU. Column filters still apply to the current category. Counts exclude new drafts.</p>
        </div>
        <Button variant="secondary" size="sm" className="shrink-0" aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} onClick={() => void handleFullscreen()}>{isFullscreen ? <Minimize2 /> : <Maximize2 />}{isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}</Button>
      </div>
      {searchActive ? <p role="status" className="border-b border-border px-4 py-2 text-sm text-text-secondary">{searchCounts.matches} product matches across all categories. Category tabs show matches / total.{searchCounts.bySheet.get(activeSheet.sheetId)?.matches === 0 ? ' No matching products in this category. Open another category or clear search. New drafts remain visible.' : ''}</p> : null}
      {fullscreenError ? <div role="alert" className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{fullscreenError}</div> : null}
      {gridActions}
      <div className="inventory-grid-tabs" role="tablist" aria-label="Inventory categories">{visibleSheets.map((sheet) => { const count = searchCounts.bySheet.get(sheet.sheetId)!; const dirty = dirtyChanges.some((change) => change.sheetId === sheet.sheetId) || unresolvedDrafts.some((row) => row.sheetId === sheet.sheetId); return <button key={sheet.sheetId} id={`inventory-category-${sheet.sheetId}`} type="button" role="tab" aria-controls="inventory-grid-panel" tabIndex={sheet.sheetId === activeSheet.sheetId ? 0 : -1} aria-selected={sheet.sheetId === activeSheet.sheetId} disabled={isSaving} className={cn('inventory-grid-tab', sheet.sheetId === activeSheet.sheetId && 'is-active')} onClick={() => selectSheet(sheet.sheetId)} onKeyDown={(event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
        event.preventDefault()
        const index = visibleSheets.findIndex((candidate) => candidate.sheetId === sheet.sheetId)
        const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? visibleSheets.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + visibleSheets.length) % visibleSheets.length
        const nextSheet = visibleSheets[nextIndex]
        selectSheet(nextSheet.sheetId)
        document.getElementById(`inventory-category-${nextSheet.sheetId}`)?.focus()
      }}>{sheet.categoryName} <span>{searchActive ? `${count.matches} / ${count.total}` : count.total}{dirty ? ' ·' : ''}</span></button> })}</div>
      <div id="inventory-grid-panel" role="tabpanel" aria-labelledby={`inventory-category-${activeSheet.sheetId}`} className={cn('inventory-grid-host', isSaving && 'is-busy')} inert={isSaving}>
        <InventoryDataGrid key={`${actorId}:${role}:${activeSheet.sheetId}`} onDiscardDraft={discardDraft} onEditingChanged={setIsEditing} rows={activeRows} searchActive={searchActive} matchesProduct={matchesProduct} pinnedDraftIds={activePinnedDraftIds} sheet={activeSheet} role={role} columnLayout={columnLayout} onColumnLayoutChange={handleColumnLayoutChange} isBusy={isSaving} onGridReady={handleGridReady} onSelectionChanged={handleSelectionChanged} onCellEditRequest={handleEdit} getGalleryItems={getGalleryItems} isGalleryBusy={isGalleryRowBusy} isRowEditable={isRowEditable} onGalleryClick={handleGalleryClick} focusDraftId={draftFocusId} onDraftFocused={handleDraftFocused} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-slate-50 px-4 py-2 text-xs text-text-secondary"><span>{activeRows.length} rows in {activeSheet.categoryName}</span></div>
    </div> : <div className="rounded-xl border border-border bg-surface p-10 text-center"><h2 className="font-semibold">{session.sheets.length ? 'No visible categories' : 'No inventory categories'}</h2><p className="mt-1 text-sm text-text-secondary">{session.sheets.length ? 'All inventory categories are hidden from the grid. Use Hidden categories to restore one.' : 'An Admin can create a category to start adding products.'}</p></div>}
    {!activeSheet ? gridActions : null}
  </section>
}

type InventoryWorkbookResponseLike = NonNullable<ReturnType<typeof useInventoryWorkbook>['data']>
