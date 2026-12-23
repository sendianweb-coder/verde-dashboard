import { hasAdminPowers } from '../roles.ts'
import type { UserRole } from '../../types/auth.ts'
import type { InventoryGridRow } from './gridAdapter.ts'
import type { InventoryWorkbookSheetMetadata } from '../../types/inventoryWorkbook.ts'

export const canManageHiddenInventoryCategories = (role: UserRole | null | undefined) =>
  hasAdminPowers(role) || role === 'STORE_KEEPER'

export const countPersistedCategoryProducts = (rows: readonly InventoryGridRow[], categoryId: string) =>
  rows.filter((row) => row.kind === 'persisted' && row.categoryId === categoryId).length

export const canHideInventoryCategory = (role: UserRole | null | undefined, persistedActiveProductCount: number) =>
  canManageHiddenInventoryCategories(role) && persistedActiveProductCount === 0

export const filterVisibleCategorySheets = (
  sheets: readonly InventoryWorkbookSheetMetadata[],
  hiddenCategoryIds: readonly string[],
  rows: readonly InventoryGridRow[],
) => {
  const hidden = new Set(hiddenCategoryIds)
  const occupied = new Set(rows.map((row) => row.categoryId))
  return sheets.filter((sheet) => !hidden.has(sheet.categoryId) || occupied.has(sheet.categoryId))
}

export const setCategoryHidden = (hiddenCategoryIds: readonly string[], categoryId: string, hidden: boolean) => {
  const ids = new Set(hiddenCategoryIds)
  if (hidden) ids.add(categoryId)
  else ids.delete(categoryId)
  return [...ids]
}

export const getHiddenCategoryItems = (
  hiddenCategoryIds: readonly string[],
  sheets: readonly InventoryWorkbookSheetMetadata[],
) => {
  const names = new Map(sheets.map((sheet) => [sheet.categoryId, sheet.categoryName]))
  return [...new Set(hiddenCategoryIds)].map((id) => ({ id, name: names.get(id) ?? id }))
}
