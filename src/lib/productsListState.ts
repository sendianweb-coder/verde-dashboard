import type { SortingState } from '@tanstack/react-table'

export type ProductStockFilter = 'all' | 'instock' | 'outofstock' | 'healthy' | 'low' | 'critical'
export type ProductBooleanFilter = 'all' | 'true' | 'false'

export interface ProductsListState {
  search: string
  category: string
  stock: ProductStockFilter
  featured: ProductBooleanFilter
  published: ProductBooleanFilter
  pageIndex: number
  pageSize: number
  sorting: SortingState
  minPrice?: string
  maxPrice?: string
  minAvailable?: string
  reservedOnly?: boolean
}

const PAGE_SIZES = new Set([5, 10, 20, 50])
const SORTABLE_COLUMNS = new Set(['name', 'category_name', 'totalQuantity', 'availableQuantity', 'price'])
const DEFAULT_PAGE_SIZE = 20
const SCROLL_STORAGE_PREFIX = 'verde:products-list:scroll:'

const parseEnum = <T extends string>(value: string | null, values: readonly T[], fallback: T): T =>
  values.includes(value as T) ? value as T : fallback

function getSingleParam(params: URLSearchParams, key: string) {
  const values = params.getAll(key)
  return values.length === 1 ? values[0] : null
}

function parsePageIndex(value: string | null, pageSize: number) {
  if (!value || !/^[1-9]\d*$/.test(value)) return 0

  const page = Number(value)
  const pageIndex = page - 1
  return Number.isSafeInteger(pageIndex) && Number.isSafeInteger(pageIndex * pageSize) ? pageIndex : 0
}

function parseSorting(params: URLSearchParams): SortingState {
  const seen = new Set<string>()
  const sorting: SortingState = []

  for (const value of params.getAll('sort')) {
    const [id, direction, extra] = value.split(':')
    if (!id || extra !== undefined || !SORTABLE_COLUMNS.has(id) || seen.has(id) || !['asc', 'desc'].includes(direction ?? '')) continue
    seen.add(id)
    sorting.push({ id, desc: direction === 'desc' })
  }

  return sorting
}

function parseDecimalFilter(value: string | null, places: number, max: number) {
  return value && new RegExp(`^\\d+(?:\\.\\d{1,${places}})?$`).test(value) && Number.isFinite(Number(value)) && Number(value) <= max ? value : undefined
}

export function parseProductsListState(params: URLSearchParams): ProductsListState {
  const pageSizeParam = getSingleParam(params, 'pageSize')
  const pageSizeValue = pageSizeParam && /^[1-9]\d*$/.test(pageSizeParam) ? Number(pageSizeParam) : NaN
  const pageSize = PAGE_SIZES.has(pageSizeValue) ? pageSizeValue : DEFAULT_PAGE_SIZE
  const category = getSingleParam(params, 'category')

  return {
    search: getSingleParam(params, 'search') ?? '',
    category: category && category !== 'all' && category.length <= 256 && category === category.trim() ? category : 'all',
    stock: parseEnum(getSingleParam(params, 'stock'), ['all', 'instock', 'outofstock', 'healthy', 'low', 'critical'], 'all'),
    featured: parseEnum(getSingleParam(params, 'featured'), ['all', 'true', 'false'], 'all'),
    published: parseEnum(getSingleParam(params, 'published'), ['all', 'true', 'false'], 'all'),
    pageIndex: parsePageIndex(getSingleParam(params, 'page'), pageSize),
    pageSize,
    sorting: parseSorting(params),
    ...Object.fromEntries(['minPrice', 'maxPrice', 'minAvailable'].flatMap((key) => {
      const value = parseDecimalFilter(getSingleParam(params, key), key === 'minAvailable' ? 3 : 2, key === 'minAvailable' ? 2147483647 : 9999999999.99)
      return value === undefined ? [] : [[key, value]]
    })),
    ...(getSingleParam(params, 'reservedOnly') === 'true' ? { reservedOnly: true } : {}),
  }
}

export function serializeProductsListState(state: ProductsListState) {
  const params = new URLSearchParams()
  const pageSize = PAGE_SIZES.has(state.pageSize) ? state.pageSize : DEFAULT_PAGE_SIZE
  const pageIndex = Number.isSafeInteger(state.pageIndex) && state.pageIndex >= 0 && Number.isSafeInteger(state.pageIndex * pageSize)
    ? state.pageIndex
    : 0
  const category = state.category !== 'all' && state.category.length <= 256 && state.category === state.category.trim()
    ? state.category
    : 'all'
  const stock = parseEnum(state.stock, ['all', 'instock', 'outofstock', 'healthy', 'low', 'critical'], 'all')
  const featured = parseEnum(state.featured, ['all', 'true', 'false'], 'all')
  const published = parseEnum(state.published, ['all', 'true', 'false'], 'all')

  if (state.search) params.set('search', state.search)
  if (category !== 'all') params.set('category', category)
  if (stock !== 'all') params.set('stock', stock)
  if (featured !== 'all') params.set('featured', featured)
  if (published !== 'all') params.set('published', published)
  for (const key of ['minPrice', 'maxPrice', 'minAvailable'] as const) {
    const value = parseDecimalFilter(state[key] ?? null, key === 'minAvailable' ? 3 : 2, key === 'minAvailable' ? 2147483647 : 9999999999.99)
    if (value !== undefined) params.set(key, value)
  }
  if (state.reservedOnly) params.set('reservedOnly', 'true')
  if (pageIndex > 0) params.set('page', String(pageIndex + 1))
  if (pageSize !== DEFAULT_PAGE_SIZE) params.set('pageSize', String(pageSize))

  const seen = new Set<string>()
  for (const { id, desc } of state.sorting) {
    if (!SORTABLE_COLUMNS.has(id) || seen.has(id)) continue
    seen.add(id)
    params.append('sort', `${id}:${desc ? 'desc' : 'asc'}`)
  }

  return params.toString()
}

export function getSafeProductsReturnUrl(value: unknown, listPath: string, origin: string) {
  if (typeof value !== 'string' || !value) return listPath

  try {
    const url = new URL(value, origin)
    if (url.origin !== origin || url.pathname !== listPath) return listPath

    const query = serializeProductsListState(parseProductsListState(url.searchParams))
    return query ? `${listPath}?${query}` : listPath
  } catch {
    return listPath
  }
}

export function getProductsListScrollStorageKey(returnTo: string, actorId = '', role = '') {
  return `${SCROLL_STORAGE_PREFIX}${encodeURIComponent(actorId)}:${encodeURIComponent(role)}:${encodeURIComponent(returnTo)}`
}

export function parseProductsListScrollPosition(value: unknown) {
  const position = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN
  return Number.isFinite(position) && position >= 0 ? position : null
}

type ProductsScrollStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function saveProductsListScroll(storage: ProductsScrollStorage | null, returnTo: string, position: number, actorId = '', role = '') {
  const scrollPosition = parseProductsListScrollPosition(position)
  if (!storage || scrollPosition === null) return

  try {
    storage.setItem(getProductsListScrollStorageKey(returnTo, actorId, role), String(scrollPosition))
  } catch {
    // Scroll restoration is best-effort when session storage is unavailable.
  }
}

export function takeProductsListScroll(storage: ProductsScrollStorage | null, returnTo: string, actorId = '', role = '') {
  if (!storage) return null

  try {
    const key = getProductsListScrollStorageKey(returnTo, actorId, role)
    const position = parseProductsListScrollPosition(storage.getItem(key))
    storage.removeItem(key)
    return position
  } catch {
    return null
  }
}

export function clearProductsListScroll(storage: ProductsScrollStorage | null, returnTo: string, actorId = '', role = '') {
  if (!storage) return

  try {
    storage.removeItem(getProductsListScrollStorageKey(returnTo, actorId, role))
  } catch {
    // A stale position is harmless if session storage is unavailable.
  }
}
