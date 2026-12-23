import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  canHideInventoryCategory,
  canManageHiddenInventoryCategories,
  countPersistedCategoryProducts,
  filterVisibleCategorySheets,
  getHiddenCategoryItems,
  setCategoryHidden,
} from './categoryVisibility.ts'
import type { InventoryGridRow } from './gridAdapter.ts'
import type { InventoryWorkbookSheetMetadata } from '../../types/inventoryWorkbook.ts'
import type { UserRole } from '../../types/auth.ts'

for (const role of ['ADMIN', 'SUPER_ADMIN', 'STORE_KEEPER'] as UserRole[]) {
  assert.equal(canManageHiddenInventoryCategories(role), true, `${role} may manage hidden categories`)
  assert.equal(canHideInventoryCategory(role, 0), true, `${role} may hide an empty category`)
}
for (const role of ['EMPLOYEE', 'ACCOUNTANT', null, undefined] as Array<UserRole | null | undefined>) {
  assert.equal(canManageHiddenInventoryCategories(role), false, `${String(role)} must not manage hidden categories`)
  assert.equal(canHideInventoryCategory(role, 0), false, `${String(role)} must not hide a category`)
}
assert.equal(canHideInventoryCategory('ADMIN', 1), false, 'persisted products prevent hiding')
assert.equal(canHideInventoryCategory('STORE_KEEPER', 1), false, 'persisted products prevent Store Keeper hiding')

const rows = [
  { id: 'persisted-child', kind: 'persisted', sheetId: 'sheet-child', categoryId: 'cat-child' },
  { id: 'persisted-other', kind: 'persisted', sheetId: 'sheet-other', categoryId: 'cat-other' },
  { id: 'draft-parent', kind: 'draft', sheetId: 'sheet-parent', categoryId: 'cat-parent' },
] as InventoryGridRow[]
assert.equal(countPersistedCategoryProducts(rows, 'cat-parent'), 0, 'drafts do not count and children stay visible')
assert.equal(countPersistedCategoryProducts(rows, 'cat-child'), 1)
assert.equal(countPersistedCategoryProducts(rows, 'cat-missing'), 0)

const sheets = [
  { sheetId: 'sheet-parent', categoryId: 'cat-parent', categoryName: 'Parent' },
  { sheetId: 'sheet-child', categoryId: 'cat-child', categoryName: 'Child', parentId: 'cat-parent' },
  { sheetId: 'sheet-other', categoryId: 'cat-other', categoryName: 'Other' },
] as unknown as InventoryWorkbookSheetMetadata[]
assert.deepEqual(filterVisibleCategorySheets(sheets, ['cat-parent'], []).map((sheet) => sheet.categoryId), ['cat-child', 'cat-other'], 'hiding a parent does not hide active child tabs')
assert.deepEqual(filterVisibleCategorySheets(sheets, [], rows).map((sheet) => sheet.categoryId), ['cat-parent', 'cat-child', 'cat-other'])
assert.deepEqual(filterVisibleCategorySheets(sheets, ['cat-child'], rows).map((sheet) => sheet.categoryId), ['cat-parent', 'cat-child', 'cat-other'], 'a hidden category with new products is visible')
assert.deepEqual(filterVisibleCategorySheets(sheets, ['cat-parent'], rows).map((sheet) => sheet.categoryId), ['cat-parent', 'cat-child', 'cat-other'], 'a local draft keeps its category visible')
assert.deepEqual(getHiddenCategoryItems(['cat-parent', 'cat-missing'], sheets), [
  { id: 'cat-parent', name: 'Parent' },
  { id: 'cat-missing', name: 'cat-missing' },
])
assert.deepEqual(setCategoryHidden([], 'cat-parent', true), ['cat-parent'])
assert.deepEqual(setCategoryHidden(['cat-parent'], 'cat-parent', false), [])
assert.deepEqual(setCategoryHidden(['cat-parent'], 'cat-other', true), ['cat-parent', 'cat-other'])

// Static wiring checks supplement pure assertions; they are not interactive page tests.
const page = readFileSync(new URL('../../pages/shared/InventoryGridPage.tsx', import.meta.url), 'utf8')
assert.match(page, /filterVisibleCategorySheets\(session\?\.sheets \?\? \[\], hiddenCategoryIds, rows\)/)
assert.match(page, /const activeSheet = useMemo\(\(\) => visibleSheets\.find/)
assert.match(page, /countPersistedCategoryProducts\(rows, activeSheet\.categoryId\)/)
assert.match(page, /values: \{ inventoryHiddenCategoryIds: nextIds \}/)
assert.match(page, /version: runtime\.data\.version/)
assert.match(page, /setCategoryHidden\(hiddenCategoryIds, activeSheet\.categoryId, true\)/)
assert.match(page, /setCategoryHidden\(hiddenCategoryIds, categoryId, false\)/)
assert.match(page, /Hidden categories/)
assert.match(page, /Hide category/)
assert.match(page, /disabled=\{!runtime\.data \|\| !canHideActiveCategory/, 'hide stays disabled until shared settings are available')
assert.doesNotMatch(page, /hasLocalWork = [^\n]*hiddenCategoriesOpen/, 'opening the hidden-categories dialog must not mark unsaved grid work')
assert.match(page, /const hasOpenDialog = [^\n]*hiddenCategoriesOpen/)
assert.match(page, /shouldRefreshInventoryWorkbook\(previous, data\)/)
assert.match(page, /applyRuntimeSettingsUpdate\(current, saved\)/)
assert.match(page, /A hidden category containing products or unsaved drafts stays visible; Restore makes it visible again even when empty/)
assert.match(page, /\{canManageHiddenCategories \? <Button[\s\S]*?>Restore<\/Button> : <span[^>]*>View only<\/span>\}/)
assert.doesNotMatch(page, /deleteCategory|useArchiveInventoryGridCategory|Archive category|categoriesQuery|parentId/)
console.log('Inventory category visibility assertions passed (roles, counts, client-side filtering, page wiring)')
