import assert from 'node:assert/strict'

import { calculateDeliveryFinancialStatement } from './deliveryFinancialStatement.ts'
import type { InternalRequest } from '@/types/request'

const base: InternalRequest = {
  id: 'REQ-1', status: 'PENDING', notes: null, createdAt: '2026-01-01T00:00:00Z',
  requester: { id: 'u1', name: 'Requester' },
  project: { id: 'p1', name: 'Project', description: null, client: null, location: null, projectType: null },
  items: [
    { id: 'i1', quantity: 2, fulfilledQuantity: 0, returnedQuantity: 1, stockAtRequest: { totalQuantity: 0, reservedQuantity: 0, availableQuantity: 0, availableAfterRequest: 0 }, currentStock: { totalQuantity: 0, reservedQuantity: 0, availableQuantity: 0 }, product: { id: 'p1', sku: 'SKU-1', name: 'One', imageUrl: null, unitOfMeasure: 'ea', price: 99, totalQuantity: 0, reservedQuantity: 0, availableQuantity: 0, stockStatus: 'instock', lowStockAmount: null, category: null } },
    { id: 'i2', quantity: 1, fulfilledQuantity: 1.5, returnedQuantity: 0, stockAtRequest: { totalQuantity: 0, reservedQuantity: 0, availableQuantity: 0, availableAfterRequest: 0 }, currentStock: { totalQuantity: 0, reservedQuantity: 0, availableQuantity: 0 }, product: { id: 'p2', sku: 'SKU-2', name: 'Two', imageUrl: null, unitOfMeasure: 'ea', price: 20, totalQuantity: 0, reservedQuantity: 0, availableQuantity: 0, stockStatus: 'instock', lowStockAmount: null, category: null } },
  ],
}

const pending = calculateDeliveryFinancialStatement(base)
assert.equal(pending.lines[0].quantity, null, 'stored zero must not imply delivery confirmation')
assert.equal(pending.lines[0].grossValue, null)
assert.equal(pending.lines[0].returnedQuantity, null, 'unconfirmed return quantities must also be dashes')
assert.equal(pending.total, null)

const confirmed = calculateDeliveryFinancialStatement({
  ...base, status: 'PICKED_UP',
  invoice: { number: 'INV-1', issuedAt: '2026-01-02T00:00:00Z', items: [{ requestItemId: 'i1', unitPrice: 0, priceSource: 'PICKUP_SNAPSHOT' }, { requestItemId: 'i2', unitPrice: 10, priceSource: 'PICKUP_SNAPSHOT' }] },
})
assert.equal(confirmed.lines[0].unitPrice, 0, 'zero price is valid')
assert.equal(confirmed.lines[0].grossValue, 0)
assert.equal(confirmed.lines[0].returnedQuantity, 1, 'returns stay separate from gross valuation')
assert.equal(confirmed.lines[1].grossValue, 15, 'fractional quantity values at snapshot price')
assert.equal(confirmed.total, 15)
assert.equal(confirmed.lines[0].priceSource, 'PICKUP_SNAPSHOT')

const fallback = calculateDeliveryFinancialStatement({ ...base, status: 'COMPLETED', items: [base.items[1]] })
assert.equal(fallback.lines[0].unitPrice, 20)
assert.equal(fallback.lines[0].priceSource, 'CURRENT_CATALOGUE')
const missing = calculateDeliveryFinancialStatement({ ...base, status: 'COMPLETED', items: [{ ...base.items[0], product: { ...base.items[0].product, price: null } }] })
assert.equal(missing.lines[0].grossValue, null)
assert.equal(missing.total, null, 'incomplete line prevents a misleading total')
const invalid = calculateDeliveryFinancialStatement({ ...base, status: 'COMPLETED', items: [{ ...base.items[0], product: { ...base.items[0].product, price: Number.NaN } }] })
assert.equal(invalid.lines[0].unitPrice, null)

console.log('deliveryFinancialStatement tests passed')
