import assert from 'node:assert/strict'
import { createRequestReturnBaseline, hasRequestReturnBaselineConflict, validateRequestReturnDraft } from './requestReturnDraft.ts'
import type { InternalRequest } from '../types/request.ts'

const request = {
  status: 'COMPLETED',
  items: [
    { id: 'item-b', fulfilledQuantity: 3, returnedQuantity: 1 },
    { id: 'item-a', fulfilledQuantity: 2, returnedQuantity: 0 },
  ],
} as Pick<InternalRequest, 'status' | 'items'>
const baseline = createRequestReturnBaseline(request)
const draft = { baseline, quantities: { 'item-a': 1.5, 'item-b': 0 } }
assert.equal(validateRequestReturnDraft(draft)?.quantities['item-a'], 1.5)
assert.equal(hasRequestReturnBaselineConflict(draft, request), false)
assert.equal(hasRequestReturnBaselineConflict(draft, { ...request, status: 'PICKED_UP' }), true)
assert.equal(hasRequestReturnBaselineConflict(draft, { ...request, items: [{ ...request.items[0], returnedQuantity: 2 }, request.items[1]] }), true)
assert.equal(validateRequestReturnDraft({ ...draft, quantities: { 'item-a': Number.NaN } }), null)
assert.equal(validateRequestReturnDraft({ baseline: null, quantities: { 'item-a': 1 } }), null, 'quantities require a captured server baseline')

console.log('request return draft checks passed')
