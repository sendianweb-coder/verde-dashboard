import type { GridState } from 'ag-grid-community'

export type InventoryGridBrowseState = Pick<GridState, 'sort' | 'filter' | 'scroll'>

const filterOperators = new Set(['empty', 'equals', 'notEqual', 'contains', 'notContains', 'startsWith', 'endsWith', 'lessThan', 'lessThanOrEqual', 'greaterThan', 'greaterThanOrEqual', 'inRange', 'blank', 'notBlank'])
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const isPosition = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0

function isSimpleFilter(value: unknown, filterType: unknown) {
  if (!isRecord(value) || value.filterType !== filterType || typeof value.type !== 'string' || !filterOperators.has(value.type)) return false
  if (value.filter !== undefined && value.filter !== null && (filterType === 'number'
    ? typeof value.filter !== 'number' || !Number.isFinite(value.filter)
    : typeof value.filter !== 'string')) return false
  return value.filterTo === undefined || value.filterTo === null || (typeof value.filterTo === 'number' && Number.isFinite(value.filterTo))
}

function isColumnFilter(value: unknown) {
  if (!isRecord(value) || !['text', 'number'].includes(String(value.filterType))) return false
  if (value.operator === undefined) return isSimpleFilter(value, value.filterType)
  if (value.operator !== 'AND' && value.operator !== 'OR') return false
  const conditions = value.conditions ?? [value.condition1, value.condition2]
  return Array.isArray(conditions) && conditions.length > 0 && conditions.every((condition) => isSimpleFilter(condition, value.filterType))
}

export function getInventoryGridBrowseState(value: unknown, columnIds: readonly string[]): InventoryGridBrowseState {
  if (!isRecord(value)) return {}
  const available = new Set(columnIds)
  const state: InventoryGridBrowseState = {}
  const seen = new Set<string>()
  if (isRecord(value.sort) && Array.isArray(value.sort.sortModel)) {
    const sortModel: NonNullable<GridState['sort']>['sortModel'] = []
    for (const item of value.sort.sortModel) {
      if (!isRecord(item) || typeof item.colId !== 'string' || !available.has(item.colId) || seen.has(item.colId) || (item.sort !== 'asc' && item.sort !== 'desc')) continue
      seen.add(item.colId)
      sortModel.push({ colId: item.colId, sort: item.sort })
    }
    if (sortModel.length) state.sort = { sortModel }
  }
  if (isRecord(value.filter) && isRecord(value.filter.filterModel)) {
    const filterModel = Object.fromEntries(Object.entries(value.filter.filterModel).filter(([id, model]) => available.has(id) && isColumnFilter(model)))
    if (Object.keys(filterModel).length) state.filter = { filterModel }
  }
  if (isRecord(value.scroll) && isPosition(value.scroll.top) && isPosition(value.scroll.left)) {
    state.scroll = { top: value.scroll.top, left: value.scroll.left }
  }
  return state
}
