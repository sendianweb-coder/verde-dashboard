import assert from 'node:assert/strict'
import { createTable, getCoreRowModel, type ColumnDef } from '@tanstack/react-table'
import { getSortableColumnIds, getTableColumnId, sanitizeTableSorting } from './dataTableState.ts'

const columns: ColumnDef<{ category: { name: string } }>[] = [
  { accessorKey: 'category.name', header: 'Category' },
  { id: 'actions', header: 'Actions', enableSorting: false, cell: () => null },
]
const table = createTable({
  data: [],
  columns,
  state: {},
  onStateChange: () => {},
  renderFallbackValue: null,
  getCoreRowModel: getCoreRowModel(),
})
const resolvedColumnIds = new Set(table.getAllLeafColumns().map((column) => column.id))
const sortableIds = getSortableColumnIds(columns)

assert.equal(getTableColumnId(columns[0]), 'category_name')
assert.deepEqual(sanitizeTableSorting([{ id: 'category_name', desc: true }], sortableIds), [{ id: 'category_name', desc: true }])
assert.deepEqual(sanitizeTableSorting([{ id: 'missing', desc: false }, { id: 'actions', desc: false }, { id: 'category_name', desc: 'yes' }], sortableIds), [])
assert.deepEqual(sanitizeTableSorting([
  { id: 'category_name', desc: false },
  { id: 'category_name', desc: true },
], sortableIds), [{ id: 'category_name', desc: false }])
assert.equal(resolvedColumnIds.has('category_name'), true, 'restored sort IDs must match the installed TanStack Table column IDs')

console.log('data table state checks passed')
