import assert from 'node:assert/strict'
import { getStockHealth } from './stockHealth.ts'
import { readFileSync } from 'node:fs'
import { catalogParams, csvCell, exportCatalogCsv, validateCatalogFilters } from './productCatalog.ts'
import { getSafeProductsReturnUrl, parseProductsListState, serializeProductsListState } from './productsListState.ts'
import type { Product } from '../types/product.ts'
import type { GetProductsParams } from '../api/products.api.ts'

for (const [available, total, expected] of [[0, 10, 'outofstock'], [2, 10, 'critical'], [2.001, 10, 'low'], [4, 10, 'low'], [4.001, 10, 'healthy'], [1, 0, 'critical']] as const) assert.equal(getStockHealth(available, total), expected)
const state = parseProductsListState(new URLSearchParams('search=ficus&category=cat&stock=low&minPrice=0.01&maxPrice=100.25&minAvailable=0.001&reservedOnly=true&featured=true&published=false&sort=availableQuantity:asc&page=3'))
assert.deepEqual(parseProductsListState(new URLSearchParams(serializeProductsListState(state))), state)
assert.equal(getSafeProductsReturnUrl(`/admin/products?${serializeProductsListState(state)}`, '/admin/products', 'https://example.com'), `/admin/products?${serializeProductsListState(state)}`)
assert.deepEqual(catalogParams(state), { categoryId: 'cat', stockHealth: 'low', featured: 'true', published: 'false', search: 'ficus', minPrice: '0.01', maxPrice: '100.25', minAvailable: '0.001', reservedOnly: true, sort: 'availableQuantity:asc' })
assert.equal(catalogParams(parseProductsListState(new URLSearchParams('stock=instock'))).stockStatus, 'instock')
assert.equal(validateCatalogFilters({ minPrice: '0.01', maxPrice: '1.00', minAvailable: '0.001' }), undefined)
assert.ok(validateCatalogFilters({ minPrice: '10', maxPrice: '9' }))
for (const value of ['-1', 'Infinity', '1e3', '1.234']) assert.ok(validateCatalogFilters({ minPrice: value }))
assert.ok(validateCatalogFilters({ minAvailable: '0.0001' }))
for (const query of ['minPrice=-1', 'minPrice=Infinity', 'minPrice=0.001', 'minAvailable=0.0001', 'minPrice=1e3', 'minPrice=1&minPrice=2']) assert.equal(parseProductsListState(new URLSearchParams(query)).minPrice, undefined)
for (const value of ['=1+1', '+SUM(A1)', '-2+3', '@SUM(A1)', '  =1', '\t=1', '\rtext', '\ntext']) assert.ok(csvCell(value).startsWith('"\''), value)
assert.equal(csvCell('a,"b"'), '"a,""b"""')
assert.equal(csvCell(null), '""')
assert.equal(csvCell('normal product'), '"normal product"')
const products = Array.from({ length: 221 }, (_, index) => ({ id: String(index), name: index === 0 ? '=SUM(A1)' : `Product ${index}`, sku: `sku-${index}`, category: { id: 'cat', name: '@Category' }, availableQuantity: index, totalQuantity: index, reservedQuantity: 0, regularPrice: index, costPrice: 'secret-cost' })) as unknown as Product[]
const calls: GetProductsParams[] = []
const progress: number[] = []
const fetchPage = async (params: GetProductsParams) => {
  calls.push(params)
  return { success: true as const, data: products.slice(params.offset, (params.offset ?? 0) + (params.limit ?? 100)), pagination: { total: products.length, limit: params.limit ?? 100, offset: params.offset ?? 0 } }
}
const csv = await exportCatalogCsv(catalogParams(state), fetchPage, false, (loaded) => progress.push(loaded))
assert.equal(csv.split('\r\n').length, 222, 'Export includes the entire filtered catalog, not the 20-row page')
assert.equal(csv.includes('secret-cost'), false)
assert.equal(csv.includes('Cost QAR'), false)
assert.ok(csv.includes("\"'=SUM(A1)\""))
assert.deepEqual(progress, [100, 200, 221])
assert.deepEqual(calls.map((call) => call.offset), [0, 100, 200])
assert.ok(calls.every((call) => call.sort === 'availableQuantity:asc' && call.facets === false && call.categoryId === 'cat' && call.reservedOnly === true))
const adminCsv = await exportCatalogCsv({}, fetchPage, true, () => {})
assert.ok(adminCsv.includes('Cost QAR') && adminCsv.includes('secret-cost'))
await assert.rejects(exportCatalogCsv({}, async () => { throw new Error('Network unavailable') }, false, () => {}), /Network unavailable/)
await assert.rejects(exportCatalogCsv({}, async (params) => ({ success: true, data: [], pagination: { total: 1, limit: 100, offset: params.offset ?? 0 } }), false, () => {}), /catalog changed/)
let callCount = 0
await assert.rejects(exportCatalogCsv({}, async () => ({ success: true, data: [products[0]], pagination: { total: ++callCount === 1 ? 2 : 3, limit: 100, offset: 0 } }), false, () => {}), /catalog changed/)
const page = readFileSync(new URL('../pages/shared/ProductsManagementPage.tsx', import.meta.url), 'utf8')
assert.match(page, /canSyncCatalog = role === 'SUPER_ADMIN'/)
assert.match(page, /\{canSyncCatalog \? <Button/)
assert.match(page, /useWooCommerceSyncStatus\(canViewSyncStatus\)/)
assert.match(page, /manualSorting/)
const controls = readFileSync(new URL('../components/shared/products/ProductCatalogToolbar.tsx', import.meta.url), 'utf8')
assert.match(controls, /pageIndex: 0/)
assert.match(controls, /aria-pressed=/)
assert.match(controls, /Remove filter/)
assert.doesNotMatch(controls, /aria-label="Product categories"|categorySearch/, 'Category pills and their search are removed')
assert.match(controls, /select name="category"/, 'Category filtering remains in More filters')
assert.match(controls, /category: String\(data.get\('category'\)/)
for (const color of ['bg-completed-bg', 'bg-pending-bg', 'bg-orange-50', 'bg-rejected-bg']) assert.ok(controls.includes(color), `Status color: ${color}`)
assert.match(controls, /aria-pressed:ring-current/, 'Selected status remains distinguishable beyond color')
console.log('Catalog URL persistence, complete CSV pagination/order, role gates and formula safety checks passed')
