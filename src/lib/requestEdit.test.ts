import assert from 'node:assert/strict'

import {
  canEditRequestItems,
  requestItemsEditDescription,
  reservedQuantityForItem,
  resolveRequestItemsEditOutcome,
} from './requestEdit.ts'
import type { RequestStatus } from '../types/request.ts'

// Only picked up and completed requests are final.
const statuses: RequestStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELED', 'PICKED_UP', 'COMPLETED']
assert.deepEqual(
  statuses.map((status) => [status, canEditRequestItems(status)]),
  [['PENDING', true], ['APPROVED', true], ['REJECTED', true], ['CANCELED', true], ['PICKED_UP', false], ['COMPLETED', false]],
)

// Staff keep approved requests approved; employees and reopened requests need approval again.
assert.equal(resolveRequestItemsEditOutcome('APPROVED', 'staff'), 'KEEPS_APPROVED')
assert.equal(resolveRequestItemsEditOutcome('APPROVED', 'requester'), 'REOPENS_FOR_APPROVAL')
assert.equal(resolveRequestItemsEditOutcome('PENDING', 'requester'), 'KEEPS_PENDING')
assert.equal(resolveRequestItemsEditOutcome('PENDING', 'staff'), 'KEEPS_PENDING')
assert.equal(resolveRequestItemsEditOutcome('REJECTED', 'requester'), 'REOPENS_FOR_APPROVAL')
assert.equal(resolveRequestItemsEditOutcome('REJECTED', 'staff'), 'REOPENS_FOR_APPROVAL')
assert.equal(resolveRequestItemsEditOutcome('CANCELED', 'requester'), 'REOPENS_FOR_APPROVAL')
assert.equal(resolveRequestItemsEditOutcome('CANCELED', 'staff'), 'REOPENS_FOR_APPROVAL')
assert.match(requestItemsEditDescription.KEEPS_APPROVED, /keeps this request approved/)
assert.match(requestItemsEditDescription.REOPENS_FOR_APPROVAL, /returns this request to Pending/)

// Stock form allowances only credit reservations this request still holds.
const item = { quantity: 5, approvedQuantity: 3 }
assert.equal(reservedQuantityForItem('PENDING', item), 5)
assert.equal(reservedQuantityForItem('APPROVED', item), 3)
assert.equal(reservedQuantityForItem('APPROVED', { quantity: 5, approvedQuantity: null }), 5)
assert.equal(reservedQuantityForItem('REJECTED', item), 0)
assert.equal(reservedQuantityForItem('CANCELED', item), 0)
assert.equal(reservedQuantityForItem('PICKED_UP', item), 0)
assert.equal(reservedQuantityForItem('COMPLETED', item), 0)

console.log('Request item edit visibility, outcomes, and stock allowance checks passed')
