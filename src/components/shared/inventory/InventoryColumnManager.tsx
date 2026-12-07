import { ArrowDown, ArrowUp, Check, Columns3, RotateCcw, Search } from 'lucide-react'
import { useMemo, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { isInventoryColumnAlwaysVisible, type InventoryColumnLayout } from '@/lib/inventoryGrid/columnLayout'
import type { InventoryWorkbookColumnMetadata } from '@/types/inventoryWorkbook'
import { cn } from '@/lib/utils'

type Props = {
  columns: readonly InventoryWorkbookColumnMetadata[]
  layout: InventoryColumnLayout
  open: boolean
  storageAvailable: boolean
  disabled?: boolean
  onOpenChange: (open: boolean) => void
  onChange: (layout: InventoryColumnLayout) => void
  onReset: () => void
}

export function InventoryColumnManager({ columns, layout, open, storageAvailable, disabled = false, onOpenChange, onChange, onReset }: Props) {
  const [search, setSearch] = useState('')
  const columnById = useMemo(() => new Map(columns.map((column) => [column.key, column])), [columns])
  const orderedColumns = useMemo(
    () => layout.orderedColumnIds.map((columnId) => columnById.get(columnId)).filter((column): column is InventoryWorkbookColumnMetadata => Boolean(column)),
    [columnById, layout.orderedColumnIds],
  )
  const filteredColumns = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    if (!query) return orderedColumns
    return orderedColumns.filter((column) => `${column.title} ${column.key}`.toLocaleLowerCase().includes(query))
  }, [orderedColumns, search])
  const hiddenColumns = useMemo(() => new Set(layout.hiddenColumnIds), [layout.hiddenColumnIds])
  const shownCount = columns.length - hiddenColumns.size

  const toggleColumn = (column: InventoryWorkbookColumnMetadata, checked: boolean) => {
    if (isInventoryColumnAlwaysVisible(column)) return
    const nextHidden = new Set(hiddenColumns)
    if (checked) nextHidden.delete(column.key)
    else nextHidden.add(column.key)
    onChange({ ...layout, hiddenColumnIds: layout.orderedColumnIds.filter((columnId) => nextHidden.has(columnId)) })
  }

  const moveColumn = (columnId: string, direction: -1 | 1) => {
    const filteredIds = filteredColumns.map((column) => column.key)
    const filteredIndex = filteredIds.indexOf(columnId)
    const neighborId = filteredIds[filteredIndex + direction]
    if (!neighborId) return
    const fromIndex = layout.orderedColumnIds.indexOf(columnId)
    const toIndex = layout.orderedColumnIds.indexOf(neighborId)
    if (fromIndex < 0 || toIndex < 0) return
    const nextOrder = [...layout.orderedColumnIds]
    nextOrder[fromIndex] = neighborId
    nextOrder[toIndex] = columnId
    onChange({ ...layout, orderedColumnIds: nextOrder })
  }

  const handleReset = () => {
    onReset()
    setSearch('')
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button variant="secondary" disabled={disabled} aria-expanded={open} aria-haspopup="dialog">
          <Columns3 className="size-4" />
          Manage columns
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" side="bottom" aria-label="Manage inventory columns" className="inventory-column-manager w-[min(25rem,calc(100vw-2rem))] p-0">
        <div className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-text-primary">Manage columns</h3>
              <p className="mt-1 text-xs text-text-secondary">Personal to this browser and category.</p>
            </div>
            <Button type="button" variant="ghost" size="sm" className="shrink-0" onClick={handleReset}>
              <RotateCcw className="size-3.5" />
              Reset view
            </Button>
          </div>

          <div>
            <label htmlFor="inventory-column-search" className="sr-only">Search available inventory fields</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-secondary" aria-hidden="true" />
              <Input id="inventory-column-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search fields" className="h-9 pl-9" />
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-text-secondary">
            <span>{shownCount} of {columns.length} shown</span>
            <span role="status" aria-live="polite" className={cn(storageAvailable ? 'text-verde-700' : 'text-warning')}>
              {storageAvailable ? <><Check className="mr-1 inline size-3.5" aria-hidden="true" />Saved on this browser</> : 'Browser storage unavailable'}
            </span>
          </div>

          <div className="inventory-column-manager-list" role="list" aria-label="Available inventory fields">
            {filteredColumns.length > 0 ? filteredColumns.map((column) => {
              const alwaysVisible = isInventoryColumnAlwaysVisible(column)
              const visible = !hiddenColumns.has(column.key)
              const columnIndex = filteredColumns.findIndex((candidate) => candidate.key === column.key)
              return (
                <div key={column.key} role="listitem" className="inventory-column-manager-row">
                  <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-text-primary">
                    <input
                      type="checkbox"
                      checked={visible}
                      disabled={alwaysVisible}
                      onChange={(event) => toggleColumn(column, event.target.checked)}
                    />
                    <span className="min-w-0 truncate">{column.title}</span>
                    {alwaysVisible ? <span className="shrink-0 text-xs text-text-secondary">Required</span> : null}
                  </label>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={`Move ${column.title} up`}
                      disabled={columnIndex === 0}
                      onClick={() => moveColumn(column.key, -1)}
                    >
                      <ArrowUp className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={`Move ${column.title} down`}
                      disabled={columnIndex === filteredColumns.length - 1}
                      onClick={() => moveColumn(column.key, 1)}
                    >
                      <ArrowDown className="size-3.5" />
                    </Button>
                  </div>
                </div>
              )
            }) : <p className="px-2 py-4 text-center text-sm text-text-secondary">No matching fields.</p>}
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
            <p className="text-xs text-text-secondary">Drag headers to reorder; changes save separately from products.</p>
            <Button type="button" variant="secondary" size="sm" onClick={() => onOpenChange(false)}>Done</Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
