import assert from 'node:assert/strict'
import { getInventoryGridBrowseState } from './browseState.ts'

const columns = ['name', 'totalQuantity']
const saved = {
  sort: { sortModel: [{ colId: 'name', sort: 'desc' }] },
  filter: { filterModel: {
    name: { filterType: 'text', type: 'contains', filter: 'ficus' },
    totalQuantity: { filterType: 'number', operator: 'AND', conditions: [
      { filterType: 'number', type: 'greaterThan', filter: 2 },
      { filterType: 'number', type: 'lessThan', filter: 20 },
    ] },
  } },
  scroll: { top: 704, left: 100 },
  rowSelection: ['product-1'],
  focusedCell: { rowIndex: 4, colId: 'name' },
  columnVisibility: { hiddenColIds: ['name'] },
}
const restored = getInventoryGridBrowseState(saved, columns)
assert.deepEqual(restored, { sort: saved.sort, filter: saved.filter, scroll: saved.scroll })
assert.deepEqual(getInventoryGridBrowseState(saved, ['name']), {
  sort: saved.sort,
  filter: { filterModel: { name: saved.filter.filterModel.name } },
  scroll: saved.scroll,
})
assert.deepEqual(getInventoryGridBrowseState({
  sort: { sortModel: [{ colId: 'name', sort: 'sideways' }, { colId: 'secret', sort: 'asc' }] },
  filter: { filterModel: { name: { filterType: 'set', values: ['ficus'] } } },
  scroll: { top: -1, left: Infinity },
}, columns), {})
assert.deepEqual(getInventoryGridBrowseState({
  filter: { filterModel: { name: { filterType: 'text', operator: 'AND', conditions: ['bad'] } } },
}, columns), {})
assert.deepEqual(getInventoryGridBrowseState(null, columns), {})
assert.deepEqual(getInventoryGridBrowseState('corrupt', columns), {})
assert.deepEqual(getInventoryGridBrowseState({
  sort: { sortModel: [{ colId: 'name', sort: 'asc' }, { colId: 'name', sort: 'desc' }] },
  scroll: { top: 0, left: 0 },
}, columns), { sort: { sortModel: [{ colId: 'name', sort: 'asc' }] }, scroll: { top: 0, left: 0 } })
console.log('Inventory grid browsing state checks passed')
