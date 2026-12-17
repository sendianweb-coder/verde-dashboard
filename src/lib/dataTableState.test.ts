import assert from 'node:assert/strict'
import { createTable, getCoreRowModel, getFilteredRowModel, getPaginationRowModel, getSortedRowModel, type ColumnDef, type PaginationState, type SortingState } from '@tanstack/react-table'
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
const emptySorting: SortingState = []
const validSorting: SortingState = [{ id: 'category_name', desc: true }]
assert.equal(sanitizeTableSorting(emptySorting, sortableIds), emptySorting, 'empty sorting must keep its reference')
assert.equal(sanitizeTableSorting(validSorting, sortableIds), validSorting, 'valid sorting must keep its reference')
const staleSorting: SortingState = [...validSorting, { id: 'missing', desc: false }]
assert.deepEqual(sanitizeTableSorting(staleSorting, sortableIds), validSorting)
assert.equal(staleSorting.length, 2, 'sanitation must not mutate persisted state')

// Mirror DataTable's controlled state/render cycle, including TanStack's queued page resets.
async function checkPaginationSettles(initialSorting: SortingState, manualPagination = false) {
  const userColumns: ColumnDef<{ name: string }>[] = [{ accessorKey: 'name' }]
  const userSortableIds = getSortableColumnIds(userColumns)
  const data = Array.from({ length: 25 }, (_, index) => ({ name: `User ${String(index).padStart(2, '0')}` }))
  let sorting = initialSorting
  let pagination: PaginationState = { pageIndex: 0, pageSize: 10 }
  let renders = 0
  const usersTable = createTable({
    data,
    columns: userColumns,
    state: {},
    onStateChange: () => {},
    renderFallbackValue: null,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    manualPagination,
    onPaginationChange: (updater) => {
      pagination = typeof updater === 'function' ? updater(pagination) : updater
      // Bound the reproduction so a regression fails instead of freezing the test process.
      if (renders < 20) queueMicrotask(render)
    },
  })
  function render() {
    renders += 1
    usersTable.setOptions((current) => ({
      ...current,
      state: { sorting: sanitizeTableSorting(sorting, userSortableIds), pagination },
    }))
    usersTable.getRowModel()
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
  render()
  await settle()
  usersTable.nextPage()
  await settle()
  assert.ok(renders < 20, `pagination must settle, not loop (${renders} renders)`)
  assert.equal(pagination.pageIndex, 1, 'next page must not reset when sorting has not changed')
  if (!manualPagination) assert.equal(usersTable.getRowModel().rows[0].original.name, initialSorting.length ? 'User 14' : 'User 10')

  render() // An unrelated action (such as row selection) must also preserve the page.
  await settle()
  assert.equal(pagination.pageIndex, 1)
  sorting = [{ id: 'name', desc: !initialSorting[0]?.desc }]
  render()
  await settle()
  assert.equal(pagination.pageIndex, manualPagination ? 1 : 0, 'real sorting changes must retain automatic page resets')
  assert.ok(renders < 20, 'sorting changes must settle too')
}

await checkPaginationSettles([])
await checkPaginationSettles([{ id: 'name', desc: true }])
await checkPaginationSettles([], true)

console.log('data table state checks passed')
