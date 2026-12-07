import { useQueryClient } from '@tanstack/react-query'
import { AlertCircle, CheckCircle2, Columns3, Maximize2, Minimize2, Plus, RefreshCw, Save, Trash2, Upload } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import './inventoryGrid.css'
import { getInventoryWorkbook } from '@/api/inventoryWorkbook.api'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { DialogFormActions } from '@/components/shared/DialogFormActions'
import { FormField } from '@/components/shared/FormField'
import { ImageUrlEditorDialog, type ImageUrlEditorTarget, type InventoryImageEditorTarget } from '@/components/shared/inventory/ImageUrlEditorDialog'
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
  useSaveInventoryWorkbookChanges,
  useUploadInventoryWorkbookImage,
  useUploadStagedInventoryImage,
} from '@/hooks/useInventoryWorkbook'
import { useRuntimeSettings, useUpdateSettings } from '@/hooks/useSettings'
import { getErrorMessage } from '@/lib/errors'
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
  createInventoryGridHistory,
  getSessionRowId,
  reconcileSaveResponse,
  recordInventoryGridEdit,
  redoInventoryGridEdit,
  undoInventoryGridEdit,
  validateInventoryField,
  type InventoryGridHistory,
  type InventoryGridRow,
  type InventoryGridSession,
} from '@/lib/inventoryGrid/gridAdapter'
import { getWorkbookRefreshMode } from '@/lib/inventoryGrid/refreshPolicy'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import type { CreateInventoryGridProductBody, InventoryWorkbookChangesResponse, InventoryWorkbookWritableField } from '@/types/inventoryWorkbook'
import type { InventoryWorkbookOptionalColumnKey } from '@/types/settings'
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

type StagedImage = { target: ImageUrlEditorTarget; image: File; previewUrl: string }
type DraftState = 'editing' | 'creating' | 'created' | 'failed'
type InventoryColumnLayoutState = { key: string; layout: InventoryColumnLayout; storageAvailable: boolean }

const getFieldFromEvent = (event: CellEditRequestEvent<InventoryGridRow>) => event.colDef.field as InventoryWorkbookWritableField | undefined

export function InventoryGridPage() {
  const role = useAuthStore((state) => state.role)
  const runtime = useRuntimeSettings()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const query = useInventoryWorkbook()
  const saveMutation = useSaveInventoryWorkbookChanges()
  const archiveMutation = useArchiveInventoryWorkbookRow()
  const createMutation = useCreateInventoryGridProduct()
  const uploadPersistedImageMutation = useUploadInventoryWorkbookImage()
  const uploadDraftImageMutation = useUploadStagedInventoryImage()
  const createCategoryMutation = useCreateInventoryGridCategory()
  const updateSettingsMutation = useUpdateSettings()
  const gridApiRef = useRef<GridApi<InventoryGridRow> | null>(null)
  const sessionSourceRef = useRef<object | null>(null)
  const sessionGenerationRef = useRef(0)
  const roleRef = useRef(role)
  const runtimeVersionRef = useRef<number | undefined>(undefined)
  const historyRef = useRef<InventoryGridHistory>(createInventoryGridHistory())
  const draftCounterRef = useRef(0)
  const stagedRef = useRef(new Map<string, StagedImage>())
  const uploadedImageUrlsRef = useRef(new Map<string, string>())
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
  const [imageTarget, setImageTarget] = useState<InventoryImageEditorTarget | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [fullscreenError, setFullscreenError] = useState<string | null>(null)
  const [columnPickerOpen, setColumnPickerOpen] = useState(false)
  const [manageColumnsOpen, setManageColumnsOpen] = useState(false)
  const [columnLayoutState, setColumnLayoutState] = useState<InventoryColumnLayoutState | null>(null)
  const [selectedColumns, setSelectedColumns] = useState<InventoryWorkbookOptionalColumnKey[]>([])
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false)
  const [categoryName, setCategoryName] = useState('')
  const [categoryDescription, setCategoryDescription] = useState('')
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
    if (sessionGenerationRef.current !== generation || useAuthStore.getState().role !== sessionRole) throw new Error('The inventory session changed. Reload the current session before continuing.')
  }, [])

  const initializeSession = useCallback((source: InventoryWorkbookResponseLike) => {
    sessionGenerationRef.current += 1
    const next = buildInventoryGridSession(source)
    setSession(next)
    setRows(next.rows)
    setActiveSheetId((current) => next.sheets.some((sheet) => sheet.sheetId === current) ? current : next.sheets[0]?.sheetId ?? '')
    setSelectedRowId(null)
    setDraftStates(new Map())
    setDraftFocusId(null)
    setValidationErrors(new Map())
    historyRef.current = createInventoryGridHistory()
    setConflict(false)
    setSaveResult(null)
    sessionSourceRef.current = source
  }, [setRows, setSession, setValidationErrors])

  useEffect(() => {
    if (roleRef.current !== role) {
      roleRef.current = role
      sessionGenerationRef.current += 1
      sessionSourceRef.current = null
      for (const staged of stagedRef.current.values()) URL.revokeObjectURL(staged.previewUrl)
      stagedRef.current.clear()
      uploadedImageUrlsRef.current.clear()
      historyRef.current = createInventoryGridHistory()
      setValidationErrors(new Map())
      setImageTarget(null)
      setArchiveTarget(null)
      setCategoryDialogOpen(false)
      setColumnPickerOpen(false)
      setManageColumnsOpen(false)
      setColumnLayoutState(null)
      setSession(null)
      setRows([])
    }
  }, [role, setRows, setSession, setValidationErrors])

  useEffect(() => {
    if (query.data && sessionSourceRef.current === null) initializeSession(query.data)
  }, [initializeSession, query.data])

  useEffect(() => () => {
    for (const staged of stagedRef.current.values()) URL.revokeObjectURL(staged.previewUrl)
    stagedRef.current.clear()
  }, [])

  const activeSheet = useMemo(() => session?.sheets.find((sheet) => sheet.sheetId === activeSheetId) ?? session?.sheets[0], [activeSheetId, session?.sheets])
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
  const dirtyChanges = useMemo(() => session ? buildDirtyChanges(rows, session) : [], [rows, session])
  const unresolvedDrafts = useMemo(() => rows.filter((row) => row.kind === 'draft' && draftStates.get(row.id) !== 'created'), [draftStates, rows])
  const activePinnedDraftIds = useMemo(() => new Set(unresolvedDrafts.filter((row) => row.sheetId === activeSheet?.sheetId).map((row) => row.id)), [activeSheet?.sheetId, unresolvedDrafts])
  const hasStagedImages = stagedRef.current.size > 0
  const hasPendingChanges = dirtyChanges.length > 0 || unresolvedDrafts.length > 0 || hasStagedImages || validationErrors.size > 0
  const hasLocalWork = hasPendingChanges || isEditing || Boolean(imageTarget) || Boolean(archiveTarget) || categoryDialogOpen || columnPickerOpen
  const dirtyCellCount = dirtyChanges.reduce((total, change) => total + Object.keys(change.fields).length, 0)
  const workbookNeedsRefresh = needsRefresh || query.isStale
  const refreshMode = getWorkbookRefreshMode(hasLocalWork, workbookNeedsRefresh)
  const productCount = rows.filter((row) => row.kind === 'persisted').length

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
      if (busyRef.current || imageTarget || archiveTarget || categoryDialogOpen || columnPickerOpen || !(event.ctrlKey || event.metaKey) || !['z', 'Z'].includes(event.key)) return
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
  }, [archiveTarget, categoryDialogOpen, columnPickerOpen, imageTarget, setValidationErrors, updateRows])

  const handleGridReady = useCallback((event: GridReadyEvent<InventoryGridRow>) => { gridApiRef.current = event.api }, [])

  const handleSelectionChanged = useCallback((event: SelectionChangedEvent<InventoryGridRow>) => {
    setSelectedRowId(event.api.getSelectedRows().find((row) => row.kind === 'persisted')?.id ?? null)
  }, [])

  const addDraft = useCallback(() => {
    if (!activeSheet || busyRef.current || hasLocalWork && conflict) return
    const draftOrder = draftCounterRef.current++
    const id = `draft:${activeSheet.sheetId}:${Date.now()}:${draftOrder}`
    const rowIndex = Math.max(activeSheet.firstDataRowIndex, ...rows.filter((row) => row.sheetId === activeSheet.sheetId).map((row) => row.rowIndex + 1))
    const draft: InventoryGridRow = { id, kind: 'draft', sheetId: activeSheet.sheetId, sheetName: activeSheet.categoryName, categoryId: activeSheet.categoryId, rowIndex, displayRowNumber: rowIndex + 1, draftOrder }
    for (const column of activeSheet.columns) {
      if (column.key === 'updatedAt') continue
      draft[column.key] = column.key === 'price' || column.key === 'totalQuantity' ? 0 : column.key === 'published' ? true : column.key === 'featured' ? false : null
    }
    updateRows((current) => [...current, draft])
    setDraftStates((current) => new Map(current).set(id, 'editing'))
    setDraftFocusId(id)
    setActiveSheetId(activeSheet.sheetId)
    setSaveError(null)
  }, [activeSheet, conflict, hasLocalWork, rows, updateRows])

  const stageImage = useCallback(async (target: InventoryImageEditorTarget, image: File) => {
    if (busyRef.current) return
    if (image.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(image.type)) throw new Error('Select a JPEG, PNG, or WebP image up to 5 MB.')
    if (target.kind === 'draft') {
      const generation = sessionGenerationRef.current
      const sessionRole = roleRef.current
      setBusy(true)
      try {
        const result = await uploadDraftImageMutation.mutateAsync({ image })
        assertCurrentSession(generation, sessionRole)
        updateRows((current) => current.map((row) => row.sheetId === target.sheetId && row.rowIndex === target.rowIndex ? { ...row, imageUrl: result.imageUrl } : row))
        setImageTarget(null)
      } finally { setBusy(false) }
      return
    }
    const key = getSessionRowId(target.sheetId, target.rowIndex)
    const existing = stagedRef.current.get(key)
    if (existing) URL.revokeObjectURL(existing.previewUrl)
    stagedRef.current.set(key, { target, image, previewUrl: URL.createObjectURL(image) })
    setImageTarget(null)
    setRows((current) => [...current])
    gridApiRef.current?.refreshCells({ columns: ['imageUrl'], force: true })
  }, [assertCurrentSession, setBusy, setRows, updateRows, uploadDraftImageMutation])

  const uploadStagedImages = useCallback(async () => {
    const generation = sessionGenerationRef.current
    const sessionRole = roleRef.current
    for (const [id, staged] of [...stagedRef.current.entries()]) {
      const row = rowsRef.current.find((candidate) => candidate.id === id)
      if (!row?.rowToken) continue
      const result = await uploadPersistedImageMutation.mutateAsync({ rowToken: row.rowToken, image: staged.image })
      assertCurrentSession(generation, sessionRole)
      uploadedImageUrlsRef.current.set(id, result.imageUrl)
      updateRows((current) => current.map((candidate) => candidate.id === id ? { ...candidate, imageUrl: result.imageUrl } : candidate))
      URL.revokeObjectURL(staged.previewUrl)
      stagedRef.current.delete(id)
    }
  }, [assertCurrentSession, updateRows, uploadPersistedImageMutation])

  const saveDelta = useCallback(async (mode: 'manual' | 'autosave') => {
    const generation = sessionGenerationRef.current
    const sessionRole = roleRef.current
    const currentSession = sessionRef.current
    if (!currentSession || !query.data || conflict && mode === 'autosave') return null
    if (validationErrorsRef.current.size > 0) throw new Error('Fix the highlighted validation errors before saving.')
    if (mode === 'autosave' && (stagedRef.current.size > 0 || imageTarget)) return null
    const rowsForSave = rowsRef.current.map((row) => uploadedImageUrlsRef.current.has(row.id) ? { ...row, imageUrl: uploadedImageUrlsRef.current.get(row.id) } : row)
    const changes = buildDirtyChanges(rowsForSave, currentSession)
    if (changes.length === 0) return null
    if (changes.length > MAX_CHANGED_ROWS) throw new Error(`Save contains ${changes.length} changed rows. Save up to ${MAX_CHANGED_ROWS} rows at a time; no rows were dropped.`)
    const result = await saveMutation.mutateAsync({ workbookId: query.data.workbook.id, workbookGeneratedAt: query.data.metadata.generatedAt, clientMutationId: `inventory-${Date.now()}-${Math.random().toString(36).slice(2)}`, saveMode: mode, changes })
    assertCurrentSession(generation, sessionRole)
    const reconciled = reconcileSaveResponse(currentSession, changes, result)
    setSession(reconciled.session)
    setRows((current) => current.map((row) => {
      const base = reconciled.session.baseline.get(row.id)
      if (base && reconciled.acknowledgedIds.has(row.id)) return { ...row, rowToken: base.rowToken, baseUpdatedAt: base.baseUpdatedAt, updatedAt: base.baseUpdatedAt, error: undefined }
      const failed = result.rows.find((item) => getSessionRowId(item.sheetId, item.rowIndex) === row.id && (item.status === 'failed' || item.status === 'conflict'))
      return failed ? { ...row, error: failed.message ?? failed.code ?? failed.status } : row
    }))
      for (const id of reconciled.acknowledgedIds) uploadedImageUrlsRef.current.delete(id)
      historyRef.current = { undo: historyRef.current.undo.filter((entry) => !reconciled.acknowledgedIds.has(entry.rowId)), redo: historyRef.current.redo.filter((entry) => !reconciled.acknowledgedIds.has(entry.rowId)) }
      setConflict(result.summary.conflictedRows > 0)
      setSaveResult(result)
      setSaveError(result.summary.failedRows || result.summary.conflictedRows ? 'Some rows need attention. Failed and conflicted edits remain in the grid.' : null)
      return result
  }, [assertCurrentSession, conflict, imageTarget, query.data, saveMutation, setRows, setSession])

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
        await createMutation.mutateAsync({ category: row.categoryId, body: bodyResult.body as CreateInventoryGridProductBody })
        assertCurrentSession(generation, sessionRole)
        results.push({ id: row.id, message: 'Created', ok: true })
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
  }, [assertCurrentSession, createMutation, draftStates, updateRows])

  const reloadCleanSession = useCallback(async () => {
    const generation = sessionGenerationRef.current
    const latest = await getInventoryWorkbook({ categories: 'all' })
    assertCurrentSession(generation, role)
    for (const staged of stagedRef.current.values()) URL.revokeObjectURL(staged.previewUrl)
    stagedRef.current.clear()
    uploadedImageUrlsRef.current.clear()
    queryClient.setQueryData(inventoryWorkbookQueryKeys.workbook(role), latest)
    initializeSession(latest)
    setNeedsRefresh(false)
    setRefreshError(null)
    setImageTarget(null)
    setArchiveTarget(null)
    setCategoryDialogOpen(false)
    setColumnPickerOpen(false)
    setManageColumnsOpen(false)
    setIsEditing(false)
  }, [assertCurrentSession, initializeSession, queryClient, role])

  const handleSave = useCallback(async () => {
    if (busyRef.current) return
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
      await uploadStagedImages()
      const result = await saveDelta('manual')
      const drafts = await saveDrafts()
      const unresolved = drafts?.some((item) => !item.ok) ?? false
      if (!unresolved && stagedRef.current.size === 0 && (!result || (result.summary.failedRows === 0 && result.summary.conflictedRows === 0))) {
        await reloadCleanSession()
        setSaveResult(result)
      }
    } catch (error) {
      setSaveError(getErrorMessage(error, { context: 'update' }))
    } finally {
      committingEditorRef.current = false
      setBusy(false)
    }
  }, [assertCurrentSession, reloadCleanSession, saveDelta, saveDrafts, setBusy, uploadStagedImages])

  useEffect(() => {
    if (!autosaveEnabled || isSaving || isEditing || dirtyChanges.length === 0 || hasStagedImages || conflict || imageTarget || validationErrors.size > 0) return
    const timer = window.setTimeout(() => {
      if (busyRef.current || validationErrorsRef.current.size > 0) return
      setBusy(true)
      void saveDelta('autosave').catch((error) => setSaveError(getErrorMessage(error, { context: 'update' }))).finally(() => setBusy(false))
    }, AUTOSAVE_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [autosaveEnabled, conflict, dirtyChanges.length, hasStagedImages, imageTarget, isEditing, isSaving, saveDelta, setBusy, validationErrors.size])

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
    if (hasLocalWork || busyRef.current) { setNeedsRefresh(true); return }
    setBusy(true)
    try { await reloadCleanSession() } catch (error) { setRefreshError(getErrorMessage(error, { context: 'load' })) }
    finally { setBusy(false) }
  }, [hasLocalWork, reloadCleanSession, setBusy])

  const autoRefreshAttemptedRef = useRef(false)
  useEffect(() => {
    if (!workbookNeedsRefresh) { autoRefreshAttemptedRef.current = false; return }
    if (!session || hasLocalWork || isSaving || autoRefreshAttemptedRef.current) return
    autoRefreshAttemptedRef.current = true
    void refreshSafely()
  }, [hasLocalWork, isSaving, refreshSafely, session, workbookNeedsRefresh])

  const handleRefresh = useCallback(() => {
    if (refreshMode === 'confirm-discard') setRefreshConfirmOpen(true)
    else if (refreshMode === 'refresh') void refreshSafely()
  }, [refreshMode, refreshSafely])

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return
      if (hasLocalWork || isSaving) setNeedsRefresh(true)
      else void refreshSafely()
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [hasLocalWork, isSaving, refreshSafely])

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
    const version = runtime.data?.version
    if (version === undefined) return
    if (runtimeVersionRef.current === undefined) {
      runtimeVersionRef.current = version
      return
    }
    if (runtimeVersionRef.current !== version) {
      runtimeVersionRef.current = version
      setNeedsRefresh(true)
    }
  }, [runtime.data?.version])

  const openSharedColumns = () => { setSelectedColumns(runtime.data?.general.inventoryWorkbookColumns ?? []); setColumnPickerOpen(true) }
  const saveColumns = async () => {
    if (!runtime.data || busyRef.current) return
    const generation = sessionGenerationRef.current
    const sessionRole = roleRef.current
    try {
      await updateSettingsMutation.mutateAsync({ section: 'general', payload: { version: runtime.data.version, values: { ...runtime.data.general, inventoryWorkbookColumns: selectedColumns }, acknowledgeImpact: false } })
      assertCurrentSession(generation, sessionRole)
      setColumnPickerOpen(false)
      setNeedsRefresh(true)
      toast.success('Workbook columns saved for all users.')
    } catch (error) { toast.error(getErrorMessage(error, { context: 'update' })) }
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
      setCategoryDialogOpen(false); setCategoryName(''); setCategoryDescription(''); await reloadCleanSession()
    } catch (error) { setSaveError(getErrorMessage(error, { context: 'create' })) }
    finally { setBusy(false) }
  }

  const handleImageClick = useCallback((row: InventoryGridRow, column: string) => {
    if (!activeSheet || busyRef.current) return
    const columnIndex = activeSheet.columns.find((candidate) => candidate.key === column)?.columnIndex ?? 0
    if (row.kind === 'draft') {
      setImageTarget({ kind: 'draft', sheetId: row.sheetId, rowIndex: row.rowIndex, columnIndex })
      return
    }
    setImageTarget({ kind: 'persisted', sheetId: row.sheetId, rowIndex: row.rowIndex, columnIndex, rowToken: row.rowToken ?? '', imageUrl: typeof row[column] === 'string' ? row[column] as string : '' })
  }, [activeSheet])
  const getImagePreviewUrl = useCallback((row: InventoryGridRow) => stagedRef.current.get(row.id)?.previewUrl, [])
  const isRowEditable = useCallback((row: InventoryGridRow) => !isSaving && (row.kind === 'persisted' || draftStates.get(row.id) !== 'created'), [draftStates, isSaving])
  const discardDraft = useCallback((draft: InventoryGridRow) => {
    if (busyRef.current || draft.kind !== 'draft' || draftStates.get(draft.id) === 'created') return
    updateRows((current) => current.filter((row) => row.id !== draft.id))
    setDraftStates((current) => { const next = new Map(current); next.delete(draft.id); return next })
    setValidationErrors((current) => new Map([...current].filter(([key]) => !key.startsWith(`${draft.id}:`))))
    setDraftResults((current) => current.filter((result) => result.id !== draft.id))
    historyRef.current = { undo: historyRef.current.undo.filter((entry) => entry.rowId !== draft.id), redo: historyRef.current.redo.filter((entry) => entry.rowId !== draft.id) }
  }, [draftStates, setValidationErrors, updateRows])
  const selectSheet = (sheetId: string) => {
    gridApiRef.current?.stopEditing()
    gridApiRef.current?.deselectAll()
    setSelectedRowId(null)
    setActiveSheetId(sheetId)
  }

  useEffect(() => {
    if ((imageTarget || archiveTarget || categoryDialogOpen || columnPickerOpen || manageColumnsOpen) && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => setFullscreenError('Exit fullscreen to use the editing dialog.'))
    }
  }, [archiveTarget, categoryDialogOpen, columnPickerOpen, imageTarget, manageColumnsOpen])

  if (query.isLoading) return <section className="space-y-6"><PageHeader title="Inventory Grid" subtitle="Edit inventory values, then save validated changes." /><LoadingState /></section>
  if (query.isError) return <section className="space-y-6"><PageHeader title="Inventory Grid" subtitle="Edit inventory values, then save validated changes." /><ErrorState error={query.error} retrying={query.isFetching} onRetry={() => void query.refetch()} /></section>
  if (!session || roleRef.current !== role) return <LoadingState />
  const statusText = isSaving ? 'Saving' : conflict ? 'Conflict' : saveError ? 'Save failed' : hasLocalWork ? 'Unsaved' : workbookNeedsRefresh ? 'Out of date' : 'Saved'
  const saveLabel = isSaving ? 'Saving...' : hasLocalWork ? `Save${dirtyChanges.length ? ` ${dirtyChanges.length} row${dirtyChanges.length === 1 ? '' : 's'}` : ''}` : 'Saved'

  const gridActions = <div className="flex flex-wrap gap-2 border-b border-border px-4 py-2">
    <Button className="inventory-grid-primary" disabled={!activeSheet || isSaving || hasLocalWork && conflict} onClick={addDraft}><Plus className="size-4" />Add product</Button>
    {activeSheet ? <InventoryColumnManager columns={availableColumns} layout={columnLayout} open={manageColumnsOpen} storageAvailable={columnStorageAvailable} disabled={isSaving} onOpenChange={setManageColumnsOpen} onChange={handleColumnLayoutChange} onReset={resetColumnLayout} /> : null}
    {role === 'ADMIN' ? <Button variant="secondary" className="inventory-grid-create" onClick={openSharedColumns} disabled={hasLocalWork || isSaving}><Columns3 className="size-4" />Add shared fields</Button> : null}
    <Button variant="secondary" className="inventory-grid-danger" disabled={!selectedRowId || isSaving || hasLocalWork} onClick={() => { const selected = rows.find((row) => row.id === selectedRowId); if (selected?.rowToken) { setSaveError(null); setArchiveTarget(selected) } }}><Trash2 className="size-4" />Archive selected</Button>
    {role === 'ADMIN' ? <Button variant="secondary" className="inventory-grid-create" onClick={() => setCategoryDialogOpen(true)} disabled={hasLocalWork || isSaving}>Create category</Button> : null}
    {isFullscreen ? <><Button variant="secondary" disabled={isSaving || refreshMode === 'disabled'} onClick={handleRefresh}>Refresh</Button><Button className="inventory-grid-primary" disabled={!hasLocalWork || isSaving} onClick={() => void handleSave()}>{saveLabel}</Button></> : null}
  </div>

  return <section className="min-w-0 space-y-6">
    <PageHeader title="Inventory Grid" subtitle="Edit inventory values, then click Save. Changes are validated server-side before updating stock." action={<div className="flex flex-wrap items-center gap-2">
      {role === 'ADMIN' ? <Button variant="secondary" disabled={hasLocalWork || isSaving} onClick={() => navigate('/admin/inventory-import')}><Upload className="size-4" />Import Excel</Button> : null}
      <Button variant="secondary" disabled={isSaving || refreshMode === 'disabled'} onClick={handleRefresh}><RefreshCw className={cn('size-4', query.isFetching && 'animate-spin')} />{refreshMode === 'confirm-discard' ? 'Reload latest' : 'Refresh'}</Button>
      <Button className="inventory-grid-primary" disabled={!hasLocalWork || isSaving} onClick={() => void handleSave()}><Save className="size-4" />{saveLabel}</Button>
    </div>} />

    {workbookNeedsRefresh ? <div className="rounded-lg border border-warning/50 bg-pending-bg px-4 py-3 text-sm" role="status">{hasLocalWork ? 'New inventory data is available. Your edits, staged images, and drafts are retained.' : 'Inventory data may have changed elsewhere. Refresh to load the latest workbook.'}</div> : null}
    {refreshError ? <p className="rounded-lg border border-error/30 bg-error/5 px-3 py-2 text-sm text-error" role="alert">{refreshError}</p> : null}
    {saveError ? <p className="rounded-lg border border-error/30 bg-error/5 px-3 py-2 text-sm text-error" role="alert">{saveError}</p> : null}
    {saveResult ? <SaveSummary result={saveResult} /> : null}
    {validationErrors.size > 0 ? <ul role="alert" className="rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error">{[...validationErrors].map(([key, message]) => <li key={key}>{message}</li>)}</ul> : null}
    {draftResults.length > 0 ? <div className="rounded-xl border border-border bg-surface p-4 text-sm"><p className="font-semibold">New product results</p><ul className="mt-2 space-y-1">{draftResults.map((result) => <li key={result.id} className={result.ok ? 'text-verde-700' : 'text-red-700'}>{result.ok ? 'Created' : result.message}</li>)}</ul></div> : null}

    <ConfirmDialog open={refreshConfirmOpen} onOpenChange={setRefreshConfirmOpen} title="Reload the latest workbook?" description="This discards unsaved cell edits, staged image replacements, and draft products. Nothing will be saved first." variant="warning" confirmLabel="Discard and reload" isLoading={isSaving || query.isFetching} onConfirm={async () => {
      if (busyRef.current) return
      setBusy(true)
      try { await reloadCleanSession(); setRefreshConfirmOpen(false) }
      catch (error) { setRefreshError(getErrorMessage(error, { context: 'load' })); throw error }
      finally { setBusy(false) }
    }} />
    <Dialog open={Boolean(archiveTarget)} onOpenChange={(open) => !open && setArchiveTarget(null)}><DialogContent><DialogHeader><DialogTitle>Archive this product?</DialogTitle><DialogDescription>{archiveTarget ? `${archiveTarget.name || archiveTarget.sku || 'This product'} will no longer appear in the workbook. Stock and audit history remain available.` : ''}</DialogDescription></DialogHeader><form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void handleArchive() }}>{saveError ? <p role="alert" className="text-sm text-red-700">{saveError}</p> : null}<DialogFormActions isSubmitting={archiveMutation.isPending} submitLabel="Archive product" submittingLabel="Archiving..." onCancel={() => setArchiveTarget(null)} /></form></DialogContent></Dialog>
    <ImageUrlEditorDialog target={imageTarget} onStage={stageImage} onClose={() => setImageTarget(null)} />

    {role === 'ADMIN' ? <Dialog open={columnPickerOpen} onOpenChange={setColumnPickerOpen}><DialogContent><DialogHeader><DialogTitle>Add shared fields</DialogTitle><DialogDescription>Choose optional Product fields made available to every Inventory Workbook user. Personal column layouts stay on each browser.</DialogDescription></DialogHeader><form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void saveColumns() }}><fieldset className="grid max-h-[55dvh] grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2" disabled={updateSettingsMutation.isPending}>{OPTIONAL_COLUMNS.map((column) => <label key={column.key} className="flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm"><input type="checkbox" checked={selectedColumns.includes(column.key)} onChange={(event) => setSelectedColumns((current) => event.target.checked ? [...current, column.key] : current.filter((key) => key !== column.key))} />{column.label}</label>)}</fieldset><DialogFormActions isSubmitting={updateSettingsMutation.isPending} submitLabel="Save shared fields" submittingLabel="Saving..." onCancel={() => setColumnPickerOpen(false)} /></form></DialogContent></Dialog> : null}
    {role === 'ADMIN' ? <Dialog open={categoryDialogOpen} onOpenChange={setCategoryDialogOpen}><DialogContent><DialogHeader><DialogTitle>Create category</DialogTitle><DialogDescription>Add a local category and refresh the workbook to create its sheet.</DialogDescription></DialogHeader><form className="space-y-4" onSubmit={createCategory}><FormField htmlFor="inventory-category-name" label="Category name"><Input id="inventory-category-name" disabled={isSaving} value={categoryName} onChange={(event) => setCategoryName(event.target.value)} /></FormField><FormField htmlFor="inventory-category-description" label="Description" hint="Optional"><Input id="inventory-category-description" disabled={isSaving} value={categoryDescription} onChange={(event) => setCategoryDescription(event.target.value)} /></FormField>{saveError ? <p role="alert" className="text-sm text-red-700">{saveError}</p> : null}<DialogFormActions isSubmitting={createCategoryMutation.isPending} submitLabel="Create category" submittingLabel="Creating..." onCancel={() => setCategoryDialogOpen(false)} /></form></DialogContent></Dialog> : null}

    {activeSheet ? <div ref={gridCardRef} className="inventory-grid-workspace overflow-hidden rounded-xl border border-border bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3"><div><h2 className="text-base font-semibold">{query.data?.workbook.name || 'Verde Inventory'}</h2><p role="status" aria-live="polite" className="text-sm text-text-secondary">{productCount} products · {session.sheets.length} categories · {statusText}{dirtyCellCount ? ` · ${dirtyChanges.length} changed rows / ${dirtyCellCount} cells` : ''}{autosaveEnabled ? ' · autosave on' : ' · manual save'}</p></div><Button variant="secondary" size="sm" aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} onClick={() => void handleFullscreen()}>{isFullscreen ? <Minimize2 /> : <Maximize2 />}{isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}</Button></div>
      {fullscreenError ? <div role="alert" className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{fullscreenError}</div> : null}
      {gridActions}
      <div className="inventory-grid-tabs" role="tablist" aria-label="Inventory categories">{session.sheets.map((sheet) => { const count = rows.filter((row) => row.sheetId === sheet.sheetId && row.kind === 'persisted').length; const dirty = dirtyChanges.some((change) => change.sheetId === sheet.sheetId) || unresolvedDrafts.some((row) => row.sheetId === sheet.sheetId); return <button key={sheet.sheetId} id={`inventory-category-${sheet.sheetId}`} type="button" role="tab" aria-controls="inventory-grid-panel" tabIndex={sheet.sheetId === activeSheet.sheetId ? 0 : -1} aria-selected={sheet.sheetId === activeSheet.sheetId} disabled={isSaving} className={cn('inventory-grid-tab', sheet.sheetId === activeSheet.sheetId && 'is-active')} onClick={() => selectSheet(sheet.sheetId)} onKeyDown={(event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
        event.preventDefault()
        const index = session.sheets.findIndex((candidate) => candidate.sheetId === sheet.sheetId)
        const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? session.sheets.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + session.sheets.length) % session.sheets.length
        const nextSheet = session.sheets[nextIndex]
        selectSheet(nextSheet.sheetId)
        document.getElementById(`inventory-category-${nextSheet.sheetId}`)?.focus()
      }}>{sheet.categoryName} <span>{count}{dirty ? ' ·' : ''}</span></button> })}</div>
      <div id="inventory-grid-panel" role="tabpanel" aria-labelledby={`inventory-category-${activeSheet.sheetId}`} className={cn('inventory-grid-host', isSaving && 'is-busy')} inert={isSaving}>
        <InventoryDataGrid onDiscardDraft={discardDraft} onEditingChanged={setIsEditing} rows={activeRows} pinnedDraftIds={activePinnedDraftIds} sheet={activeSheet} role={role} columnLayout={columnLayout} onColumnLayoutChange={handleColumnLayoutChange} isBusy={isSaving} onGridReady={handleGridReady} onSelectionChanged={handleSelectionChanged} onCellEditRequest={handleEdit} getImagePreviewUrl={getImagePreviewUrl} isRowEditable={isRowEditable} onImageClick={handleImageClick} focusDraftId={draftFocusId} onDraftFocused={handleDraftFocused} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-slate-50 px-4 py-2 text-xs text-text-secondary"><span>{activeRows.length} rows in {activeSheet.categoryName}</span></div>
    </div> : <div className="rounded-xl border border-border bg-surface p-10 text-center"><h2 className="font-semibold">No inventory categories</h2><p className="mt-1 text-sm text-text-secondary">An Admin can create a category to start adding products.</p></div>}
    {!activeSheet ? gridActions : null}
  </section>
}

type InventoryWorkbookResponseLike = NonNullable<ReturnType<typeof useInventoryWorkbook>['data']>
