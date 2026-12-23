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
assert.equal(confirmed.lines[1].unitPrice, 10)
assert.equal(confirmed.lines[1].grossValue, 15, 'fractional quantity values at snapshot price')
assert.equal(confirmed.total, 15)
assert.equal(confirmed.lines[0].priceSource, 'PICKUP_SNAPSHOT')
assert.equal(confirmed.estimated, false)

const fallback = calculateDeliveryFinancialStatement({ ...base, status: 'COMPLETED', items: [base.items[1]] })
assert.equal(fallback.lines[0].unitPrice, 20)
assert.equal(fallback.lines[0].priceSource, 'CURRENT_CATALOGUE')
const missing = calculateDeliveryFinancialStatement({ ...base, status: 'COMPLETED', items: [{ ...base.items[0], product: { ...base.items[0].product, price: null } }] })
assert.equal(missing.lines[0].grossValue, null)
assert.equal(missing.total, null, 'incomplete line prevents a misleading total')
const invalid = calculateDeliveryFinancialStatement({ ...base, status: 'COMPLETED', items: [{ ...base.items[0], product: { ...base.items[0].product, price: Number.NaN } }] })
assert.equal(invalid.lines[0].unitPrice, null)

const approvedEstimate = calculateDeliveryFinancialStatement({
  ...base, status: 'APPROVED',
  items: [
    { ...base.items[0], approvedQuantity: 1.5, fulfilledQuantity: 8, returnedQuantity: 3 },
    { ...base.items[1], approvedQuantity: 0, fulfilledQuantity: 4 },
  ],
  invoice: { number: 'STALE', issuedAt: '2026-01-02T00:00:00Z', items: [{ requestItemId: 'i1', unitPrice: 1, priceSource: 'PICKUP_SNAPSHOT' }, { requestItemId: 'i2', unitPrice: 5, priceSource: 'PICKUP_SNAPSHOT' }] },
})
assert.equal(approvedEstimate.estimated, true)
assert.equal(approvedEstimate.confirmed, false)
assert.equal(approvedEstimate.lines[0].quantity, 1.5, 'approved fractional quantity is used before pickup')
assert.equal(approvedEstimate.lines[0].unitPrice, 99, 'estimate ignores stale invoice snapshot and uses current catalogue price')
assert.equal(approvedEstimate.lines[0].priceSource, 'CURRENT_CATALOGUE')
assert.equal(approvedEstimate.lines[0].grossValue, 148.5, 'approved fractional quantity values at current catalogue price')
assert.equal(approvedEstimate.lines[0].returnedQuantity, null, 'returns stay separate until pickup')
assert.equal(approvedEstimate.lines[1].quantity, 0, 'explicit approved zero is a real zero')
assert.equal(approvedEstimate.lines[1].grossValue, 0)
assert.equal(approvedEstimate.total, 148.5, 'estimate ignores stale fulfilled quantities and invoice snapshots')

const missingApprovedQuantity = calculateDeliveryFinancialStatement({
  ...base, status: 'APPROVED',
  items: [{ ...base.items[0], approvedQuantity: null }, { ...base.items[1], approvedQuantity: 1 }],
})
assert.equal(missingApprovedQuantity.lines[0].quantity, null, 'null approval must not fall back to requested quantity')
assert.equal(missingApprovedQuantity.lines[0].grossValue, null)
assert.equal(missingApprovedQuantity.total, null, 'missing approved quantity prevents an estimated total')

const missingApprovedPrice = calculateDeliveryFinancialStatement({
  ...base, status: 'APPROVED',
  items: [{ ...base.items[0], approvedQuantity: 2, product: { ...base.items[0].product, price: null } }, { ...base.items[1], approvedQuantity: 1 }],
})
assert.equal(missingApprovedPrice.lines[0].quantity, 2)
assert.equal(missingApprovedPrice.lines[0].unitPrice, null)
assert.equal(missingApprovedPrice.lines[0].grossValue, null)
assert.equal(missingApprovedPrice.total, null, 'nonzero approved line without price prevents an estimated total')

const zeroWithoutPrice = calculateDeliveryFinancialStatement({
  ...base, status: 'APPROVED',
  items: [{ ...base.items[0], approvedQuantity: 0, product: { ...base.items[0].product, price: null } }, { ...base.items[1], approvedQuantity: 2 }],
})
assert.equal(zeroWithoutPrice.lines[0].quantity, 0)
assert.equal(zeroWithoutPrice.lines[0].unitPrice, null, 'missing price stays missing, not zero')
assert.equal(zeroWithoutPrice.lines[0].grossValue, 0, 'zero approved quantity has zero gross value')
assert.equal(zeroWithoutPrice.total, 40, 'zero approved line without price does not block the total')

const zeroPriceApproved = calculateDeliveryFinancialStatement({
  ...base, status: 'APPROVED',
  items: [{ ...base.items[0], approvedQuantity: 2, product: { ...base.items[0].product, price: 0 } }],
})
assert.equal(zeroPriceApproved.lines[0].unitPrice, 0, 'zero catalogue price is valid')
assert.equal(zeroPriceApproved.lines[0].grossValue, 0)
assert.equal(zeroPriceApproved.total, 0)

const transitionItems = [{ ...base.items[1], approvedQuantity: 1, fulfilledQuantity: 1.5, product: { ...base.items[1].product, price: 25 } }]
const transitionInvoice = { number: 'INV-2', issuedAt: '2026-01-02T00:00:00Z', items: [{ requestItemId: 'i2', unitPrice: 10, priceSource: 'PICKUP_SNAPSHOT' as const }] }
const beforePickup = calculateDeliveryFinancialStatement({ ...base, status: 'APPROVED', items: transitionItems, invoice: transitionInvoice })
const afterPickup = calculateDeliveryFinancialStatement({ ...base, status: 'PICKED_UP', items: transitionItems, invoice: transitionInvoice })
assert.equal(beforePickup.lines[0].quantity, 1)
assert.equal(beforePickup.lines[0].unitPrice, 25, 'estimate uses current catalogue price despite snapshot')
assert.equal(beforePickup.lines[0].grossValue, 25)
assert.equal(beforePickup.total, 25)
assert.equal(afterPickup.estimated, false)
assert.equal(afterPickup.confirmed, true)
assert.equal(afterPickup.lines[0].quantity, 1.5, 'pickup switches from approved to fulfilled quantity')
assert.equal(afterPickup.lines[0].unitPrice, 10, 'pickup snapshot wins after pickup')
assert.equal(afterPickup.lines[0].priceSource, 'PICKUP_SNAPSHOT')
assert.equal(afterPickup.lines[0].grossValue, 15)
assert.equal(afterPickup.total, 15)

for (const status of ['PENDING', 'REJECTED', 'CANCELED'] as const) {
  const unconfirmed = calculateDeliveryFinancialStatement({
    ...base, status,
    items: [{ ...base.items[0], approvedQuantity: 2, fulfilledQuantity: 2 }],
  })
  assert.equal(unconfirmed.estimated, false)
  assert.equal(unconfirmed.confirmed, false)
  assert.equal(unconfirmed.lines[0].quantity, null, `${status} stays unconfirmed`)
  assert.equal(unconfirmed.lines[0].grossValue, null)
  assert.equal(unconfirmed.lines[0].returnedQuantity, null)
  assert.equal(unconfirmed.total, null)
}

console.log('deliveryFinancialStatement tests passed')
