import assert from 'node:assert/strict'
import { createRequestItemsBaseline, hasRequestItemsBaselineConflict, validateRequestItemDecisionDraft, validateRequestItemsBaseline } from './requestEditDraft.ts'
import type { InternalRequest } from '../types/request.ts'

const request = {
  status: 'PENDING',
  items: [
    { id: 'item-2', product: { id: 'product-2' }, quantity: 3, approvedQuantity: null, fulfilledQuantity: 0, returnedQuantity: 0, itemStatus: 'PENDING', issueReason: null, issueComment: null },
    { id: 'item-1', product: { id: 'product-1' }, quantity: 2, approvedQuantity: null, fulfilledQuantity: 0, returnedQuantity: 0, itemStatus: 'PENDING', issueReason: null, issueComment: null },
  ],
} as Pick<InternalRequest, 'status' | 'items'>
const baseline = createRequestItemsBaseline(request)
assert.deepEqual(baseline.items.map((item) => item.id), ['item-1', 'item-2'])
assert.equal(validateRequestItemsBaseline(baseline)?.status, 'PENDING')
assert.equal(hasRequestItemsBaselineConflict(baseline, request), false)
assert.equal(hasRequestItemsBaselineConflict(baseline, { ...request, status: 'APPROVED' }), true)
assert.equal(hasRequestItemsBaselineConflict(baseline, { ...request, items: [{ ...request.items[0], quantity: 4 }, request.items[1]] }), true)
assert.equal(hasRequestItemsBaselineConflict(baseline, { ...request, items: [request.items[0]] }), true)
assert.equal(validateRequestItemsBaseline({ ...baseline, items: [{ ...baseline.items[0], quantity: Number.NaN }] }), null)
assert.equal(validateRequestItemDecisionDraft({ baseline, values: { 'item-1': { approvedQuantity: 2, status: 'APPROVED', reason: '', comment: '' } } })?.values['item-1'].approvedQuantity, 2)
assert.equal(validateRequestItemDecisionDraft({ baseline: null, values: { 'item-1': { approvedQuantity: Number.NaN, status: 'APPROVED', reason: '', comment: '' } } }), null)

console.log('request item baseline checks passed')
