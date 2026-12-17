import type { SortingState } from '@tanstack/react-table'

type ColumnIdentity = {
  id?: string
  accessorKey?: unknown
  header?: unknown
  enableSorting?: boolean
}

export function getTableColumnId(column: ColumnIdentity): string {
  return column.id
    ?? (typeof column.accessorKey === 'string' ? column.accessorKey.replaceAll('.', '_') : undefined)
    ?? (typeof column.header === 'string' ? column.header : '')
}

export function getSortableColumnIds(columns: readonly ColumnIdentity[]) {
  return new Set(columns.filter((column) => column.enableSorting !== false).map(getTableColumnId).filter(Boolean))
}

export function sanitizeTableSorting(value: unknown, sortableIds: ReadonlySet<string>): SortingState {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const sorting = value.filter((item): item is { id: string; desc: boolean } => {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || typeof item.desc !== 'boolean') return false
    if (!sortableIds.has(item.id) || seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
  // TanStack treats a new sorting reference as a change and queues a page reset.
  return sorting.length === value.length ? value as SortingState : sorting
}
