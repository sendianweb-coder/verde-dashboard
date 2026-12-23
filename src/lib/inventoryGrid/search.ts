import type { InventoryGridRow } from './gridAdapter.ts'

export function createInventoryProductMatcher(search: string) {
  const query = search.trim().toLowerCase()
  return (row: InventoryGridRow): boolean => !query || [row.name, row.sku].some((value) => String(value ?? '').toLowerCase().includes(query))
}

export function getInventorySearchCounts(rows: readonly InventoryGridRow[], sheetIds: readonly string[], matchesProduct: (row: InventoryGridRow) => boolean) {
  const bySheet = new Map(sheetIds.map((id) => [id, { matches: 0, total: 0 }]))
  let matches = 0
  for (const row of rows) {
    if (row.kind !== 'persisted') continue
    const count = bySheet.get(row.sheetId)
    if (!count) continue
    count.total += 1
    if (matchesProduct(row)) {
      count.matches += 1
      matches += 1
    }
  }
  return { bySheet, matches }
}
