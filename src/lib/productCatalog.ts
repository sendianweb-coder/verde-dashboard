import type { GetProductsParams, ProductCatalogResponse } from '@/api/products.api'
import type { Product } from '@/types/product'
import type { ProductsListState } from './productsListState'
import { getStockHealth, stockHealthLabels } from './stockHealth.ts'

export function catalogParams(state: ProductsListState): GetProductsParams {
  return {
    categoryId: state.category === 'all' ? undefined : state.category,
    featured: state.featured === 'all' ? undefined : state.featured,
    published: state.published === 'all' ? undefined : state.published,
    ...(state.stock === 'instock' ? { stockStatus: 'instock' as const } : { stockHealth: state.stock === 'all' ? undefined : state.stock }),
    search: state.search.trim() || undefined,
    minPrice: state.minPrice,
    maxPrice: state.maxPrice,
    minAvailable: state.minAvailable,
    reservedOnly: state.reservedOnly || undefined,
    sort: state.sorting.length ? state.sorting.map(({ id, desc }) => `${id}:${desc ? 'desc' : 'asc'}`).join(',') : undefined,
  }
}

export function validateCatalogFilters(values: Pick<ProductsListState, 'minPrice' | 'maxPrice' | 'minAvailable'>) {
  for (const key of ['minPrice', 'maxPrice', 'minAvailable'] as const) {
    const value = values[key]
    const places = key === 'minAvailable' ? 3 : 2
    const max = key === 'minAvailable' ? 2147483647 : 9999999999.99
    if (value && (!new RegExp(`^\\d+(?:\\.\\d{1,${places}})?$`).test(value) || !Number.isFinite(Number(value)) || Number(value) > max)) return `Enter nonnegative decimal values (prices: 2 decimal places; quantities: 3).`
  }
  if (values.minPrice && values.maxPrice && Number(values.minPrice) > Number(values.maxPrice)) return 'Minimum price must not exceed maximum price.'
  return undefined
}

export function csvCell(value: unknown) {
  const text = String(value ?? '')
  // Quoting alone does not stop spreadsheet formulas, including whitespace-prefixed ones.
  const safe = /^[\s\uFEFF]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text) ? `'${text}` : text
  return `"${safe.replaceAll('"', '""')}"`
}

export function catalogCsvRows(products: Product[], canViewCost: boolean) {
  return products.map((product) => [
    product.name, product.sku, product.category?.name ?? 'Uncategorized',
    product.availableQuantity, product.totalQuantity, product.reservedQuantity, stockHealthLabels[getStockHealth(product.availableQuantity, product.totalQuantity)], product.regularPrice,
    ...(canViewCost ? [product.costPrice] : []),
  ].map(csvCell).join(','))
}

export async function exportCatalogCsv(
  params: GetProductsParams,
  fetchPage: (params: GetProductsParams) => Promise<ProductCatalogResponse>,
  canViewCost: boolean,
  progress: (loaded: number, total: number) => void,
) {
  // shortcut: pagination is not a snapshot; use server-side snapshots if exports must isolate concurrent edits.
  const rows = [['Product', 'SKU', 'Category', 'Available', 'Total', 'Reserved', 'Status', 'Price QAR', ...(canViewCost ? ['Cost QAR'] : [])].map(csvCell).join(',')]
  let offset = 0
  let expectedTotal: number | undefined
  const seen = new Set<string>()
  do {
    const response = await fetchPage({ ...params, facets: false, limit: 100, offset })
    expectedTotal ??= response.pagination.total
    if (response.pagination.total !== expectedTotal || (response.data.length === 0 && offset < expectedTotal)) throw new Error('The catalog changed during export. Please try again.')
    for (const product of response.data) {
      if (seen.has(product.id)) throw new Error('The catalog changed during export. Please try again.')
      seen.add(product.id)
    }
    rows.push(...catalogCsvRows(response.data, canViewCost))
    offset += response.data.length
    progress(offset, expectedTotal)
  } while (offset < expectedTotal)
  if (offset !== expectedTotal) throw new Error('The catalog changed during export. Please try again.')
  return '\uFEFF' + rows.join('\r\n')
}
