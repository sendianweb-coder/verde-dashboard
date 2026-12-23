import {
  CellStyleModule,
  ClientSideRowModelModule,
  ExternalFilterModule,
  type IRowNode,
  ColumnApiModule,
  type ColDef,
  type CellEditRequestEvent,
  NumberFilterModule,
  PinnedRowModule,
  RenderApiModule,
  RowApiModule,
  ScrollApiModule,
  type GridApi,
  type GridState,
  GridStateModule,
  RowSelectionModule,
  SelectEditorModule,
  TextEditorModule,
  TextFilterModule,
  themeQuartz,
  enableDevValidations,
  type SelectionChangedEvent,
  type GridReadyEvent,
} from 'ag-grid-community'
import { AgGridProvider, AgGridReact } from 'ag-grid-react'
import { AlertCircle, ImageOff, ImagePlus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { usePageSessionState } from '@/hooks/usePageSessionState'
import { getInventoryGridBrowseState } from '@/lib/inventoryGrid/browseState'
import { gallerySyncLabel } from '@/lib/inventoryGrid/gallery'
import { formatInventoryDateTime } from '@/lib/inventoryGrid/dateTimeCells'
import {
  buildInventoryColumnState,
  getAvailableInventoryColumns,
  getInventoryColumnLayoutFromState,
  type InventoryColumnLayout,
} from '@/lib/inventoryGrid/columnLayout'
import { partitionInventoryGridRows, type InventoryGridRow } from '@/lib/inventoryGrid/gridAdapter'
import type { GalleryViewImage } from '@/components/shared/inventory/ProductGalleryDialog'
import type { InventoryWorkbookSheetMetadata } from '@/types/inventoryWorkbook'
import type { UserRole } from '@/types/auth'
import { cn } from '@/lib/utils'

if (import.meta.env.DEV) enableDevValidations()

const modules = [
  ClientSideRowModelModule,
  ExternalFilterModule,
  ColumnApiModule,
  GridStateModule,
  TextEditorModule,
  PinnedRowModule,
  RenderApiModule,
  RowApiModule,
  ScrollApiModule,
  SelectEditorModule,
  TextFilterModule,
  NumberFilterModule,
  RowSelectionModule,
  CellStyleModule,
]

const theme = themeQuartz.withParams({
  backgroundColor: '#ffffff',
  foregroundColor: '#181d26',
  borderColor: '#e0e2e6',
  headerBackgroundColor: '#f8fafc',
  headerTextColor: '#525252',
  accentColor: '#1b61c9',
  rowBorder: { style: 'solid', width: 1, color: '#e0e2e6' },
  rowHeight: 44,
  headerHeight: 40,
  spacing: 6,
  fontFamily: 'InterVariable, Inter, sans-serif',
  fontSize: 13,
})

const numberFields = new Set(['price', 'salePrice', 'costPrice', 'totalQuantity'])
const booleanFields = new Set(['published', 'featured'])
const visibilityValues = ['visible', 'hidden', '']

type Props = {
  rows: InventoryGridRow[]
  searchActive: boolean
  matchesProduct: (row: InventoryGridRow) => boolean
  sheet: InventoryWorkbookSheetMetadata
  role: UserRole | null
  columnLayout: InventoryColumnLayout
  onColumnLayoutChange: (layout: InventoryColumnLayout) => void
  isBusy?: boolean
  onCellEditRequest: (event: CellEditRequestEvent<InventoryGridRow>) => void
  onGalleryClick: (row: InventoryGridRow, imageKey?: string) => void
  onSelectionChanged?: (event: SelectionChangedEvent<InventoryGridRow>) => void
  onGridReady?: (event: GridReadyEvent<InventoryGridRow>) => void
  getGalleryItems?: (row: InventoryGridRow) => GalleryViewImage[]
  isRowEditable?: (row: InventoryGridRow) => boolean
  isGalleryBusy?: (row: InventoryGridRow) => boolean
  focusDraftId?: string | null
  pinnedDraftIds?: ReadonlySet<string>
  onDraftFocused?: () => void
  onEditingChanged: (editing: boolean) => void
  onDiscardDraft: (row: InventoryGridRow) => void
}

function GalleryThumb({ image, index, disabled, onOpen }: { image: GalleryViewImage; index: number; disabled: boolean; onOpen: () => void }) {
  const [failed, setFailed] = useState(false)
  return (
    <button
      type="button"
      className="inventory-gallery-thumb"
      aria-label={`${index === 0 ? 'Main image' : `Image ${index + 1}`}${failed ? ', failed to load' : ''}`}
      onClick={onOpen}
      disabled={disabled}
    >
      {failed ? <ImageOff className="size-4" aria-hidden="true" /> : <img src={image.url} alt="" loading="lazy" onError={() => setFailed(true)} />}
    </button>
  )
}

function GalleryCell({ row, images, onClick, disabled }: { row: InventoryGridRow; images: GalleryViewImage[]; onClick: (imageKey?: string) => void; disabled: boolean }) {
  const name = String(row.name ?? row.sku ?? 'product')
  const status = row.kind === 'persisted' ? gallerySyncLabel(row.gallery?.syncStatus, row.gallery?.syncError) : null
  return (
    <div className="inventory-gallery-cell">
      <div className="inventory-gallery-strip" aria-label={`${images.length} of 5 images for ${name}`}>
        {images.length === 0 ? <span className="inventory-gallery-placeholder">No image</span> : null}
        {images.map((image, index) => <GalleryThumb key={image.key} image={image} index={index} disabled={disabled} onOpen={() => onClick(image.key)} />)}
      </div>
      <div className="inventory-gallery-fixed">
        <button
          type="button"
          className="inventory-gallery-add"
          onClick={() => onClick()}
          disabled={disabled}
          aria-label={`${images.length === 0 ? 'Add images' : 'Manage images'} for ${name}`}
        >
          <ImagePlus className="size-4" aria-hidden="true" />
        </button>
        <span className="inventory-gallery-count">{images.length}/5</span>
        {status ? <span title={status} className="text-amber-700"><AlertCircle className="size-3" aria-hidden="true" /><span className="sr-only">{status}</span></span> : null}
      </div>
    </div>
  )
}

function ToggleCell({ row, field, onEdit, disabled }: { row: InventoryGridRow; field: 'published' | 'featured'; onEdit: (value: boolean) => void; disabled: boolean }) {
  const checked = row[field] === true
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={`${field === 'published' ? 'Published' : 'Featured'} for ${String(row.name ?? row.sku ?? 'product')}`}
      className={cn('inventory-grid-toggle', checked && 'is-checked')}
      onClick={() => onEdit(!checked)}
      disabled={disabled}
    >
      <span aria-hidden="true" />
    </button>
  )
}

export function InventoryDataGrid({ rows, searchActive, matchesProduct, sheet, role, columnLayout, onColumnLayoutChange, isBusy = false, onCellEditRequest, onGalleryClick, onSelectionChanged, onGridReady, getGalleryItems, isGalleryBusy, isRowEditable = () => true, focusDraftId, pinnedDraftIds, onDraftFocused, onEditingChanged, onDiscardDraft }: Props) {
  const apiRef = useRef<GridApi<InventoryGridRow> | null>(null)
  const [gridReadyVersion, setGridReadyVersion] = useState(0)
  const { pinnedTopRows, bodyRows } = useMemo(() => partitionInventoryGridRows(rows, pinnedDraftIds), [pinnedDraftIds, rows])
  const availableColumns = useMemo(() => getAvailableInventoryColumns(sheet.columns, role), [role, sheet.columns])
  const browseColumnIds = useMemo(() => availableColumns.map((column) => column.key), [availableColumns])
  const validateBrowse = useCallback((value: unknown) => getInventoryGridBrowseState(value, browseColumnIds), [browseColumnIds])
  const [browse, setBrowse] = usePageSessionState(`inventory-grid-browse:${sheet.sheetId}`, {}, true, validateBrowse)
  const [initialBrowse] = useState<GridState>(() => ({ ...validateBrowse(browse), partialColumnState: true }))
  const isExternalFilterPresent = useCallback(() => searchActive, [searchActive])
  const doesExternalFilterPass = useCallback((node: IRowNode<InventoryGridRow>) => !node.data || node.data.kind !== 'persisted' || matchesProduct(node.data), [matchesProduct])
  const hasDraftRows = rows.some((row) => row.kind === 'draft')
  const hasRowErrors = rows.some((row) => Boolean(row.error))
  const systemColumnIds = useMemo(() => [hasRowErrors ? 'error' : null, hasDraftRows ? 'draftActions' : null].filter((columnId): columnId is string => Boolean(columnId)), [hasDraftRows, hasRowErrors])
  const availableColumnIds = useMemo(() => availableColumns.map((column) => column.key).join('|'), [availableColumns])
  const applyColumnLayout = useCallback(() => {
    const api = apiRef.current
    if (!api) return
    api.applyColumnState({ state: buildInventoryColumnState(columnLayout, availableColumns, role, systemColumnIds), applyOrder: true })
  }, [availableColumns, columnLayout, role, systemColumnIds])

  useEffect(() => { applyColumnLayout() }, [applyColumnLayout, availableColumnIds, gridReadyVersion])
  useEffect(() => { apiRef.current?.setGridAriaProperty('label', `${sheet.categoryName} inventory records`) }, [sheet.categoryName])
  useEffect(() => {
    if (!focusDraftId || !apiRef.current) return
    const frame = window.requestAnimationFrame(() => {
      const api = apiRef.current
      const node = api?.getRowNode(focusDraftId) ?? Array.from({ length: api?.getPinnedTopRowCount() ?? 0 }, (_, index) => api?.getPinnedTopRow(index)).find((candidate) => candidate?.data?.id === focusDraftId)
      const firstEditableColumn = availableColumns.find((column) => !column.readOnly && column.key !== 'updatedAt')
      if (!api || !node || node.rowIndex == null || !firstEditableColumn) return
      if (node.rowPinned === 'top') api.startEditingCell({ rowIndex: node.rowIndex, rowPinned: 'top', colKey: firstEditableColumn.key })
      else {
        api.ensureNodeVisible(node, 'bottom')
        api.startEditingCell({ rowIndex: node.rowIndex, colKey: firstEditableColumn.key })
      }
      onDraftFocused?.()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [availableColumns, focusDraftId, onDraftFocused, rows])
  const columnDefs = useMemo<ColDef<InventoryGridRow>[]>(() => {
    const columns: ColDef<InventoryGridRow>[] = availableColumns.map((column) => {
    const base: ColDef<InventoryGridRow> = {
      colId: column.key,
      field: column.key,
      headerName: column.title,
      width: Math.max(100, column.width || 120),
      minWidth: column.key === 'name' ? 180 : 100,
      editable: (params) => !column.readOnly && Boolean(params.data && isRowEditable(params.data)),
      sortable: true,
      filter: numberFields.has(column.key) ? 'agNumberColumnFilter' : 'agTextColumnFilter',
      cellClass: numberFields.has(column.key) ? 'ag-right-aligned-cell inventory-grid-number' : undefined,
      cellClassRules: {
        'inventory-grid-dirty': (params) => Boolean(params.data?.error),
      },
    }
    if (column.key === 'updatedAt') {
      return { ...base, editable: false, filter: false, valueFormatter: ({ value }) => formatInventoryDateTime(value) }
    }
    if (column.key === 'imageUrl') {
      return { ...base, editable: false, width: 270, minWidth: 200, cellRenderer: (params: { data: InventoryGridRow }) => params.data ? <GalleryCell row={params.data} images={getGalleryItems?.(params.data) ?? []} disabled={isBusy || Boolean(isGalleryBusy?.(params.data)) || column.readOnly || !isRowEditable(params.data)} onClick={(imageKey) => onGalleryClick(params.data, imageKey)} /> : null }
    }
    if (booleanFields.has(column.key)) {
      return { ...base, editable: false, width: 112, minWidth: 112, cellRenderer: (params: { data: InventoryGridRow }) => params.data ? <ToggleCell row={params.data} disabled={isBusy || column.readOnly || !isRowEditable(params.data)} field={column.key as 'published' | 'featured'} onEdit={(value) => onCellEditRequest({ data: params.data, colDef: base, newValue: value, oldValue: params.data[column.key] } as CellEditRequestEvent<InventoryGridRow>)} /> : null }
    }
    if (column.key === 'catalogVisibility') return { ...base, cellEditor: 'agSelectCellEditor', cellEditorParams: { values: visibilityValues } }
    if (numberFields.has(column.key)) return { ...base, cellEditor: 'agTextCellEditor', filter: 'agNumberColumnFilter', cellDataType: false }
    return { ...base, cellEditor: 'agTextCellEditor', cellDataType: 'text' }
    })
    if (hasDraftRows) columns.unshift({
      colId: 'draftActions', headerName: 'Draft', width: 180, minWidth: 180, editable: false, sortable: false, filter: false,
      cellRenderer: ({ data }: { data?: InventoryGridRow }) => data?.kind === 'draft'
        ? isBusy || isRowEditable(data) ? <span className="inline-flex items-center gap-2"><span>New product</span><button type="button" className="text-sm text-red-700 underline underline-offset-2" disabled={isBusy} onClick={() => onDiscardDraft(data)}>Discard</button></span> : <span>Created</span>
        : null,
    })
    if (hasRowErrors) columns.unshift({
      field: 'error', headerName: 'Needs attention', width: 280, minWidth: 180, editable: false, sortable: false, filter: false,
      cellRenderer: ({ value }: { value?: string }) => value ? <span role="alert" className="text-sm text-red-700" title={value}>{value}</span> : null,
    })
    return columns
  }, [availableColumns, getGalleryItems, hasDraftRows, hasRowErrors, isBusy, isGalleryBusy, isRowEditable, onCellEditRequest, onDiscardDraft, onGalleryClick])

  return (
    <AgGridProvider modules={modules}>
      <div className="inventory-grid-table" aria-label={`${sheet.categoryName} inventory records`} aria-busy={isBusy}>
        <AgGridReact<InventoryGridRow>
          theme={theme}
          initialState={initialBrowse}
          onStateUpdated={({ state }) => setBrowse((current) => {
            const next = validateBrowse(state)
            return JSON.stringify(current) === JSON.stringify(next) ? current : next
          })}
          rowData={bodyRows}
          isExternalFilterPresent={isExternalFilterPresent}
          doesExternalFilterPass={doesExternalFilterPass}
          onModelUpdated={({ api }) => {
            for (const node of api.getSelectedNodes()) if (!node.displayed) node.setSelected(false)
          }}
          pinnedTopRowData={pinnedTopRows}
          columnDefs={columnDefs}
          maintainColumnOrder
          defaultColDef={{ resizable: true, sortable: true, suppressHeaderMenuButton: true }}
          getRowId={({ data }) => data.id}
          readOnlyEdit
          singleClickEdit
          stopEditingWhenCellsLoseFocus
          rowSelection={{ mode: 'singleRow', enableClickSelection: true, isRowSelectable: ({ data }) => data?.kind === 'persisted' }}
          onCellEditRequest={onCellEditRequest}
          onSelectionChanged={onSelectionChanged}
          onGridReady={(event) => {
            apiRef.current = event.api
            event.api.setGridAriaProperty('label', `${sheet.categoryName} inventory records`)
            setGridReadyVersion((current) => current + 1)
            onGridReady?.(event)
          }}
          onColumnMoved={(event) => {
            if (!event.finished || !['uiColumnMoved', 'uiColumnDragged'].includes(event.source)) return
            onColumnLayoutChange(getInventoryColumnLayoutFromState(event.api.getColumnState(), sheet.columns, role))
          }}
          onColumnVisible={(event) => {
            if (!['uiColumnDragged', 'columnMenu'].includes(event.source)) return
            onColumnLayoutChange(getInventoryColumnLayoutFromState(event.api.getColumnState(), sheet.columns, role))
          }}
          onCellEditingStarted={() => onEditingChanged(true)}
          onCellEditingStopped={() => onEditingChanged(false)}
          overlayNoRowsTemplate={searchActive ? 'No matching products shown. Try another category, clear search, or check this category’s column filters. New drafts remain pinned above.' : 'No products shown in this category. Check column filters or use Add product to create a draft.'}
        />
      </div>
    </AgGridProvider>
  )
}
