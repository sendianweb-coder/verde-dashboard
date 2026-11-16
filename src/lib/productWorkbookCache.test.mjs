import assert from 'node:assert/strict'
import { QueryClient, QueryObserver } from '@tanstack/query-core'
import { invalidateProductAndWorkbookCaches } from './queryInvalidation.ts'
import { getWorkbookRefreshMode } from './inventoryGrid/refreshPolicy.ts'

const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 1000 } } })
let productFetches = 0
let workbookFetches = 0
const productObserver = new QueryObserver(client, {
  queryKey: ['products', 'detail', 'p1'],
  queryFn: async () => ++productFetches,
})
const workbookObserver = new QueryObserver(client, {
  queryKey: ['inventory-workbook', 'all'],
  queryFn: async () => ++workbookFetches,
})
const unsubscribeProduct = productObserver.subscribe(() => {})
const unsubscribeWorkbook = workbookObserver.subscribe(() => {})

await Promise.all([productObserver.refetch(), workbookObserver.refetch()])
await invalidateProductAndWorkbookCaches(client)
assert.equal(productFetches, 2, 'product details refresh after a save')
assert.equal(workbookFetches, 1, 'active workbook sessions are marked stale without refetch/remount')
assert.equal(client.getQueryState(['inventory-workbook', 'all'])?.isInvalidated, true)
assert.equal(getWorkbookRefreshMode(false, true), 'refresh')
assert.equal(getWorkbookRefreshMode(true, true), 'confirm-discard')
assert.equal(getWorkbookRefreshMode(true, false), 'disabled')

unsubscribeProduct()
unsubscribeWorkbook()
client.clear()
console.info('Product/workbook cache invalidation and dirty-refresh policy checks passed')
