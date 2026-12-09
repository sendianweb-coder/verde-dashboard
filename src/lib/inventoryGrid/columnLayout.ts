import type { InventoryWorkbookColumnMetadata } from '@/types/inventoryWorkbook'
import type { UserRole } from '@/types/auth'

/** Cost data is visible to ADMIN and SUPER_ADMIN. Kept inline so this module stays
 * free of runtime imports (src/lib/inventoryGrid/gridAdapter.test.ts loads it directly). */
const hasAdminCostVisibility = (role: UserRole | null | undefined) => role === 'ADMIN' || role === 'SUPER_ADMIN'

export const INVENTORY_COLUMN_LAYOUT_VERSION = 2
const LEGACY_INVENTORY_COLUMN_LAYOUT_VERSION = 1

export type InventoryColumnLayout = {
  orderedColumnIds: string[]
  hiddenColumnIds: string[]
}

export type InventoryColumnStateLike = {
  colId: string
  hide?: boolean | null
}

export interface InventoryColumnStorage {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem?: (key: string) => void
}

export type InventoryColumnLayoutReadResult = {
  layout: InventoryColumnLayout
  storageAvailable: boolean
  hadStoredValue: boolean
}

const SYSTEM_COLUMN_IDS = new Set(['draftActions', 'error'])
const ALWAYS_VISIBLE_COLUMN_IDS = new Set(['sku', 'name', 'price', 'totalQuantity', 'updatedAt'])
const INVENTORY_COLUMN_GROUP = ['totalQuantity', 'unitOfMeasure', 'costPrice'] as const
const INVENTORY_COLUMN_GROUP_IDS = new Set<string>(INVENTORY_COLUMN_GROUP)

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

const stringArray = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

export const isInventoryDataColumn = (column: InventoryWorkbookColumnMetadata) => !SYSTEM_COLUMN_IDS.has(column.key)

export const isInventoryColumnAlwaysVisible = (column: InventoryWorkbookColumnMetadata) =>
  column.alwaysVisible === true || column.required === true || ALWAYS_VISIBLE_COLUMN_IDS.has(column.key)

export const getAvailableInventoryColumns = (columns: readonly InventoryWorkbookColumnMetadata[], role: UserRole | null | undefined) =>
  columns.filter((column) => {
    if (!isInventoryDataColumn(column)) return false
    if (column.minimumRole && column.minimumRole !== role && !(column.minimumRole === 'ADMIN' && hasAdminCostVisibility(role))) return false
    if (column.key === 'costPrice' && !hasAdminCostVisibility(role)) return false
    return true
  })

const getInventoryColumnStorageKeyForVersion = (version: number, role: UserRole | null | undefined, categoryId: string) =>
  `verde:inventory-grid:columns:v${version}:${encodeURIComponent(role ?? 'anonymous')}:${encodeURIComponent(categoryId)}`

export const getInventoryColumnStorageKey = (role: UserRole | null | undefined, categoryId: string) =>
  getInventoryColumnStorageKeyForVersion(INVENTORY_COLUMN_LAYOUT_VERSION, role, categoryId)

const getLegacyInventoryColumnStorageKey = (key: string) => {
  const currentVersionMarker = `:v${INVENTORY_COLUMN_LAYOUT_VERSION}:`
  if (!key.includes(currentVersionMarker)) return null
  return key.replace(currentVersionMarker, `:v${LEGACY_INVENTORY_COLUMN_LAYOUT_VERSION}:`)
}

const groupInventoryColumnLayout = (layout: InventoryColumnLayout): InventoryColumnLayout => {
  const groupedColumnIds = INVENTORY_COLUMN_GROUP.filter((columnId) => layout.orderedColumnIds.includes(columnId))
  if (groupedColumnIds.length < 2) return layout

  const firstGroupedColumnIndex = layout.orderedColumnIds.findIndex((columnId) => INVENTORY_COLUMN_GROUP_IDS.has(columnId))
  const orderWithoutGroup = layout.orderedColumnIds.filter((columnId) => !INVENTORY_COLUMN_GROUP_IDS.has(columnId))
  const insertionIndex = layout.orderedColumnIds.slice(0, firstGroupedColumnIndex).filter((columnId) => !INVENTORY_COLUMN_GROUP_IDS.has(columnId)).length
  const orderedColumnIds = [...orderWithoutGroup]
  orderedColumnIds.splice(insertionIndex, 0, ...groupedColumnIds)
  const hiddenColumnIds = new Set(layout.hiddenColumnIds)

  return {
    orderedColumnIds,
    hiddenColumnIds: orderedColumnIds.filter((columnId) => hiddenColumnIds.has(columnId)),
  }
}

export const normalizeInventoryColumnLayout = (
  value: unknown,
  columns: readonly InventoryWorkbookColumnMetadata[],
  role: UserRole | null | undefined,
): InventoryColumnLayout => {
  const availableColumns = getAvailableInventoryColumns(columns, role)
  const availableIds = new Set(availableColumns.map((column) => column.key))
  const defaultOrder = availableColumns.map((column) => column.key)
  const candidate = isRecord(value) ? value : {}
  const order = stringArray(candidate.orderedColumnIds)
  const hidden = new Set(stringArray(candidate.hiddenColumnIds))
  const seen = new Set<string>()
  const orderedColumnIds = [
    ...order.filter((columnId) => availableIds.has(columnId) && !seen.has(columnId) && seen.add(columnId)),
    ...defaultOrder.filter((columnId) => !seen.has(columnId) && seen.add(columnId)),
  ]
  const alwaysVisible = new Set(availableColumns.filter(isInventoryColumnAlwaysVisible).map((column) => column.key))

  return {
    orderedColumnIds,
    hiddenColumnIds: orderedColumnIds.filter((columnId) => hidden.has(columnId) && !alwaysVisible.has(columnId)),
  }
}

export const getDefaultInventoryColumnLayout = (
  columns: readonly InventoryWorkbookColumnMetadata[],
  role: UserRole | null | undefined,
) => groupInventoryColumnLayout(normalizeInventoryColumnLayout(undefined, columns, role))

export const getInventoryColumnLayoutFromState = (
  state: readonly InventoryColumnStateLike[],
  columns: readonly InventoryWorkbookColumnMetadata[],
  role: UserRole | null | undefined,
) => normalizeInventoryColumnLayout({
  orderedColumnIds: state.map((column) => column.colId),
  hiddenColumnIds: state.filter((column) => column.hide === true).map((column) => column.colId),
}, columns, role)

export const buildInventoryColumnState = (
  layout: InventoryColumnLayout,
  columns: readonly InventoryWorkbookColumnMetadata[],
  role: UserRole | null | undefined,
  systemColumnIds: readonly string[] = [],
): InventoryColumnStateLike[] => {
  const normalized = normalizeInventoryColumnLayout(layout, columns, role)
  const hidden = new Set(normalized.hiddenColumnIds)
  const system = [...new Set(systemColumnIds)].filter((columnId) => SYSTEM_COLUMN_IDS.has(columnId))
  return [
    ...system.map((colId) => ({ colId, hide: false })),
    ...normalized.orderedColumnIds.map((colId) => ({ colId, hide: hidden.has(colId) })),
  ]
}

export const getInventoryColumnStorage = (): InventoryColumnStorage | null => {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export const readInventoryColumnLayout = (
  storage: InventoryColumnStorage | null | undefined,
  key: string,
  columns: readonly InventoryWorkbookColumnMetadata[],
  role: UserRole | null | undefined,
): InventoryColumnLayoutReadResult => {
  const fallback = getDefaultInventoryColumnLayout(columns, role)
  if (!storage) return { layout: fallback, storageAvailable: false, hadStoredValue: false }

  let raw: string | null
  let legacyKey: string | null = null
  let readingLegacy = false
  try {
    raw = storage.getItem(key)
    if (raw === null) {
      legacyKey = getLegacyInventoryColumnStorageKey(key)
      if (legacyKey) {
        raw = storage.getItem(legacyKey)
        readingLegacy = raw !== null
      }
    }
  } catch {
    return { layout: fallback, storageAvailable: false, hadStoredValue: false }
  }

  if (raw === null) return { layout: fallback, storageAvailable: true, hadStoredValue: false }
  if (!raw) return { layout: fallback, storageAvailable: true, hadStoredValue: readingLegacy }

  try {
    const normalized = normalizeInventoryColumnLayout(JSON.parse(raw), columns, role)
    if (!readingLegacy || !legacyKey) return { layout: normalized, storageAvailable: true, hadStoredValue: true }

    const migrated = groupInventoryColumnLayout(normalized)
    if (writeInventoryColumnLayout(storage, key, migrated)) {
      try { storage.removeItem?.(legacyKey) } catch { /* best effort: the new key is authoritative */ }
    }
    return { layout: migrated, storageAvailable: true, hadStoredValue: true }
  } catch {
    return { layout: fallback, storageAvailable: true, hadStoredValue: true }
  }
}

export const writeInventoryColumnLayout = (
  storage: InventoryColumnStorage | null | undefined,
  key: string,
  layout: InventoryColumnLayout,
): boolean => {
  if (!storage) return false
  try {
    storage.setItem(key, JSON.stringify({
      version: INVENTORY_COLUMN_LAYOUT_VERSION,
      orderedColumnIds: layout.orderedColumnIds,
      hiddenColumnIds: layout.hiddenColumnIds,
    }))
    return true
  } catch {
    return false
  }
}
