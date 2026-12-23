import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createInventoryProductMatcher, getInventorySearchCounts } from './search.ts'
import { partitionInventoryGridRows, type InventoryGridRow } from './gridAdapter.ts'

const rows = [
  { id: 'fern', kind: 'persisted', sheetId: 'indoor', name: 'Boston Fern', sku: 'FN-123', brand: 'Special brand', imageUrl: 'https://unique-image.test', costPrice: 765 },
  { id: 'palm', kind: 'persisted', sheetId: 'outdoor', name: 'Fan Palm', sku: 'PL-456' },
  { id: 'draft', kind: 'draft', sheetId: 'indoor', name: 'Boston Fern', sku: 'FN-NEW' },
  { id: 'placeholder', kind: 'draft', sheetId: 'indoor', draftOrder: 1 },
] as InventoryGridRow[]
const before = structuredClone(rows)
for (const query of ['', '   ', '\t']) assert(rows.every(createInventoryProductMatcher(query)))
for (const query of ['fern', ' FERn ', 'boston f', 'fn-12', 'N-123']) assert(createInventoryProductMatcher(query)(rows[0]))
for (const query of ['special brand', 'unique-image', '765', 'fern boston', 'indoor']) assert(!createInventoryProductMatcher(query)(rows[0]))
assert(!createInventoryProductMatcher('fern')({ ...rows[0], name: null, sku: null }))
const matchesFern = createInventoryProductMatcher('fern')
const counts = getInventorySearchCounts(rows, ['indoor', 'outdoor', 'empty'], matchesFern)
assert.equal(counts.matches, 1)
assert.deepEqual([...counts.bySheet], [['indoor', { matches: 1, total: 1 }], ['outdoor', { matches: 0, total: 1 }], ['empty', { matches: 0, total: 0 }]])
const edited = rows.map((row) => row.id === 'palm' ? { ...row, name: 'Fern palm' } : row)
assert.equal(getInventorySearchCounts(edited, ['indoor', 'outdoor'], matchesFern).matches, 2)
assert.equal(getInventorySearchCounts(rows.map((row) => ({ ...row, sku: 'EDITED-SKU' })), ['indoor', 'outdoor'], createInventoryProductMatcher('edited')).matches, 2)
const { pinnedTopRows, bodyRows } = partitionInventoryGridRows(rows, new Set(['draft', 'placeholder']))
assert.deepEqual(pinnedTopRows.map((row) => row.id).sort(), ['draft', 'placeholder'])
assert.equal(bodyRows.filter(matchesFern).length, 1)
assert.equal(bodyRows.filter(createInventoryProductMatcher('')).length, 2)
assert.deepEqual(rows, before)

// Static wiring checks supplement pure assertions; they are not interactive grid tests.
const grid = readFileSync(new URL('../../components/shared/inventory/InventoryDataGrid.tsx', import.meta.url), 'utf8')
const page = readFileSync(new URL('../../pages/shared/InventoryGridPage.tsx', import.meta.url), 'utf8')
assert.match(grid, /const modules = \[[\s\S]*?ExternalFilterModule/)
assert.match(grid, /isExternalFilterPresent=\{isExternalFilterPresent\}/)
assert.match(grid, /doesExternalFilterPass=\{doesExternalFilterPass\}/)
assert.match(grid, /useCallback\(\(\) => searchActive, \[searchActive\]\)/)
assert.match(grid, /matchesProduct\(node.data\), \[matchesProduct\]\)/)
assert.match(grid, /rowData=\{bodyRows\}/)
assert.match(grid, /pinnedTopRowData=\{pinnedTopRows\}/)
assert.match(grid, /if \(!node.displayed\) node.setSelected\(false\)/)
assert.doesNotMatch(grid, /quickFilterText|setFilterModel/)
assert.match(page, /usePageSessionState\('inventory-grid-product-search', '', true, validateProductSearch\)/)
assert.match(page, /const changeProductSearch[\s\S]*?stopEditing\(\)[\s\S]*?deselectAll\(\)[\s\S]*?setProductSearch\(value\)/)
assert.match(page, /id="inventory-product-search"[^>]*disabled=\{isSaving\}/)
assert.match(page, /disabled=\{isSaving\} onClick=\{\(\) => changeProductSearch\(''\)\}/)
assert.match(page, /rows=\{activeRows\} searchActive=\{searchActive\} matchesProduct=\{matchesProduct\}/)
assert.match(page, /count.matches.*count.total/)
assert.match(page, /No matching products in this category/)
// Placement: the search input sits in the workbook header row before Fullscreen, with no separate search section.
const header = page.slice(page.indexOf('className="inventory-grid-workspace'), page.indexOf('inventory-grid-tabs'))
assert.ok(header.indexOf('id="inventory-product-search"') < header.indexOf("'Fullscreen'"))
assert.equal(page.split('id="inventory-product-search"').length, 2)
assert.match(page, /sm:ml-auto sm:w-80/, 'Desktop search stays right-aligned before Fullscreen')
assert.match(page, /htmlFor="inventory-product-search" className="sr-only"/)
assert.match(page, /id="inventory-product-search-hint" className="sr-only"/)
assert.match(page, /\{searchActive \? <p role="status"[\s\S]{0,120}product matches across all categories/)
assert.doesNotMatch(page, /space-y-2 border-b border-border px-4 py-3/)
console.log('Inventory product search assertions passed (matcher, counts, draft pinning, static wiring)')
