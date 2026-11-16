import assert from 'node:assert/strict'
import {
  activityCounterpart,
  activityDirection,
  activityOrderRoute,
  activityQuantitySign,
  activityRequestRoute,
  canLinkOrder,
  canLinkRequest,
} from './projectHub/activity.ts'
import { ACTIVITY_LABELS, activityDirectionLabel, INVOICE_STATUS_LABELS, ORDER_STATUS_LABELS, REQUEST_STATUS_LABELS } from './projectHub/labels.ts'
import { correctionEndpoints, isCorrectableTransfer } from './projectHub/corrections.ts'
import { payloadFingerprint, stableOperationKey } from './projectHub/operationKey.ts'
import { buildProjectPageQuery, pageCountFor, offsetToPage, pageToOffset, PROJECT_PAGE_SIZE, trimmedSearchTerm } from './projectHub/pagination.ts'

assert.equal(Object.keys(ACTIVITY_LABELS).length, 7)
assert.deepEqual(Object.keys(REQUEST_STATUS_LABELS), ['PENDING', 'APPROVED', 'REJECTED', 'PICKED_UP', 'COMPLETED', 'CANCELED'])
assert.deepEqual(Object.keys(ORDER_STATUS_LABELS), ['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'])
assert.deepEqual(Object.keys(INVOICE_STATUS_LABELS), ['DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'VOID'])
// Stage 1 wording: plain, directional movement labels the site team can read at a glance.
assert.equal(activityDirectionLabel('PROJECT_TO_PROJECT', true), 'Sent to another site')
assert.equal(activityDirectionLabel('PROJECT_TO_PROJECT', false), 'Received from another site')
assert.equal(activityDirectionLabel('WAREHOUSE_TO_PROJECT', true), 'Received from warehouse')
assert.equal(activityDirectionLabel('PROJECT_TO_WAREHOUSE', false), 'Returned to warehouse')
assert.equal(activityDirectionLabel('OPENING', false), 'Count recorded')
assert.equal(activityDirectionLabel('INTERNAL_USE', false), 'Picked up from warehouse')
assert.equal(activityDirectionLabel('CUSTOMER_ORDER', false), 'Order record')
assert.equal(ACTIVITY_LABELS.RETURN, 'Returned to warehouse')
// Correction flow: only linked transfer events are correctable and endpoints reverse exactly.
assert.equal(isCorrectableTransfer({ transferId: 't1', kind: 'PROJECT_TO_PROJECT' }), true)
assert.equal(isCorrectableTransfer({ transferId: 't1', kind: 'OPENING' }), false)
assert.equal(isCorrectableTransfer({ transferId: null, kind: 'RETURN' }), false)
assert.deepEqual(correctionEndpoints({ transferId: 't1', kind: 'WAREHOUSE_TO_PROJECT', fromProjectId: null, toProjectId: 'p1' }), { fromProjectId: 'p1', toProjectId: undefined, correctionOfId: 't1' })
assert.deepEqual(correctionEndpoints({ transferId: 't2', kind: 'PROJECT_TO_WAREHOUSE', fromProjectId: 'p1', toProjectId: null }), { fromProjectId: undefined, toProjectId: 'p1', correctionOfId: 't2' })

// Operation keys: stable layout independent of key order; uuids satisfy the server pattern.
assert.match(stableOperationKey('transfer'), /^[A-Za-z0-9-]{8,100}$/)
assert.equal(payloadFingerprint({ a: 1, b: { c: [2, 3] }, note: 'x' }), payloadFingerprint({ note: 'x', b: { c: [2, 3] }, a: 1 }))
assert.notEqual(payloadFingerprint({ items: [{ productId: 'p1', quantity: 1 }] }), payloadFingerprint({ items: [{ productId: 'p1', quantity: 2 }] }))

// Section pagination beyond 20 rows: pageIndex ↔ offset translation stays exact.
assert.equal(PROJECT_PAGE_SIZE, 20)
assert.equal(pageToOffset(0, 20), 0)
assert.equal(pageToOffset(1, 20), 20) // page two starts after the first 21-row page
assert.equal(pageToOffset(2, 20), 40)
assert.equal(pageToOffset(7, 50), 350)
assert.equal(pageToOffset(-1, 20), 0) // invalid page indexes clamp to page one
assert.equal(pageToOffset(NaN, 20), 0)
assert.equal(pageToOffset(1.9, 20), 20)
assert.equal(pageToOffset(2, 0), 0) // zero page size cannot brick state
assert.equal(offsetToPage(0, 20), 0)
assert.equal(offsetToPage(20, 20), 1)
assert.equal(offsetToPage(45, 20), 2)
assert.equal(offsetToPage(-40, 20), 0)
assert.equal(offsetToPage(40, 0), 0)
assert.equal(pageCountFor(0, 20), 1) // at least one page keeps controls enabled
assert.equal(pageCountFor(1, 20), 1)
assert.equal(pageCountFor(20, 20), 1)
assert.equal(pageCountFor(21, 20), 2)
assert.equal(pageCountFor(45, 20), 3)
assert.equal(pageCountFor(21, 50), 1)
assert.equal(pageCountFor(-5, 20), 1)

// Committed search: trimmed for the server, omitted entirely when empty.
assert.equal(trimmedSearchTerm('  steel pipe  '), 'steel pipe')
assert.equal(trimmedSearchTerm('   '), undefined)
assert.equal(trimmedSearchTerm(''), undefined)

// Section query params: pagination always sent; empty search/filters omitted.
assert.deepEqual(
  buildProjectPageQuery({ limit: 20, offset: 40, search: '  rebar  ' }),
  { limit: 20, offset: 40, search: 'rebar' },
)
assert.deepEqual(
  buildProjectPageQuery({ limit: 50, offset: 100, search: '   ', type: 'OPENING', status: undefined }),
  { limit: 50, offset: 100, type: 'OPENING' },
)
assert.deepEqual(
  buildProjectPageQuery({ limit: 20, offset: 0, search: '', status: 'PENDING' }),
  { limit: 20, offset: 0, status: 'PENDING' },
)
// Sane fallbacks for corrupted page state instead of crashing or negative offsets.
assert.deepEqual(buildProjectPageQuery({ limit: NaN, offset: -40, search: '' }), { limit: 1, offset: 0 })

// Activity direction/sign: resolved from actual endpoints against the viewed project, never a hardcoded kind list.
const siteOut = { kind: 'PROJECT_TO_PROJECT', fromProjectId: 'p1', toProjectId: 'p2', orderId: null }
const siteIn = { kind: 'PROJECT_TO_PROJECT', fromProjectId: 'p2', toProjectId: 'p1', orderId: null }
assert.equal(activityDirection(siteOut, 'p1'), 'out') // transfer leaves the viewed site
assert.equal(activityQuantitySign(activityDirection(siteOut, 'p1')), '−')
assert.equal(activityDirectionLabel('PROJECT_TO_PROJECT', activityDirection(siteOut, 'p1') === 'out'), 'Sent to another site')
assert.equal(activityDirection(siteIn, 'p1'), 'in')
assert.equal(activityQuantitySign(activityDirection(siteIn, 'p1')), '+')
assert.equal(activityDirectionLabel('PROJECT_TO_PROJECT', activityDirection(siteIn, 'p1') === 'out'), 'Received from another site')
// Warehouse-bound and legacy request flows keep their kind direction even without recorded endpoints.
assert.equal(activityDirection({ kind: 'PROJECT_TO_WAREHOUSE', fromProjectId: 'p1', toProjectId: null, orderId: null }, 'p1'), 'out') // warehouse return leaves the viewed site
assert.equal(activityDirection({ kind: 'RETURN', fromProjectId: 'p1', toProjectId: null, orderId: null }, 'p1'), 'out') // legacy request return
assert.equal(activityDirection({ kind: 'RETURN', fromProjectId: null, toProjectId: null, orderId: null }, 'p1'), 'out') // legacy return with lost endpoints
assert.equal(activityDirection({ kind: 'INTERNAL_USE', fromProjectId: null, toProjectId: 'p1', orderId: null }, 'p1'), 'in') // request pickup
assert.equal(activityDirection({ kind: 'INTERNAL_USE', fromProjectId: null, toProjectId: null, orderId: null }, 'p1'), 'in')
assert.equal(activityDirection({ kind: 'WAREHOUSE_TO_PROJECT', fromProjectId: null, toProjectId: 'p1', orderId: null }, 'p1'), 'in')
assert.equal(activityDirection({ kind: 'OPENING', fromProjectId: null, toProjectId: 'p1', orderId: null }, 'p1'), 'in') // opening adds to the site
assert.equal(activityDirection({ kind: 'CUSTOMER_ORDER', fromProjectId: null, toProjectId: null, orderId: 'o1' }, 'p1'), 'in') // requested order
assert.equal(activityDirection({ kind: 'RETURN', fromProjectId: null, toProjectId: null, orderId: 'o1' }, 'p1'), 'in') // order cancellation restocks

// Counterparts: recorded endpoints win, warehouse only where the kind implies it, else unavailable (never inferred).
assert.equal(activityCounterpart({ ...siteOut, fromProjectName: 'Site A', toProjectName: 'Site B' }, 'p1'), 'Site B')
assert.equal(activityCounterpart({ ...siteIn, fromProjectName: 'Site B', toProjectName: 'Site A' }, 'p1'), 'Site B')
assert.equal(activityCounterpart({ kind: 'PROJECT_TO_PROJECT', fromProjectId: 'p1', toProjectId: 'p2', orderId: null, fromProjectName: 'Site A', toProjectName: null }, 'p1'), 'Unavailable') // site name missing
assert.equal(activityCounterpart({ kind: 'PROJECT_TO_WAREHOUSE', fromProjectId: 'p1', toProjectId: null, orderId: null, fromProjectName: 'Site A', toProjectName: null }, 'p1'), 'Warehouse')
assert.equal(activityCounterpart({ kind: 'WAREHOUSE_TO_PROJECT', fromProjectId: null, toProjectId: 'p1', orderId: null, fromProjectName: null, toProjectName: 'Site A' }, 'p1'), 'Warehouse')
assert.equal(activityCounterpart({ kind: 'INTERNAL_USE', fromProjectId: null, toProjectId: 'p1', orderId: null, fromProjectName: null, toProjectName: 'Site A' }, 'p1'), 'Warehouse')
assert.equal(activityCounterpart({ kind: 'RETURN', fromProjectId: 'p1', toProjectId: null, orderId: null, fromProjectName: 'Site A', toProjectName: null }, 'p1'), 'Warehouse') // legacy request return
assert.equal(activityCounterpart({ kind: 'RETURN', fromProjectId: null, toProjectId: null, orderId: 'o1', fromProjectName: null, toProjectName: null }, 'p1'), 'Unavailable') // order cancellation
assert.equal(activityCounterpart({ kind: 'CUSTOMER_ORDER', fromProjectId: null, toProjectId: null, orderId: 'o1', fromProjectName: null, toProjectName: null }, 'p1'), 'Unavailable')
assert.equal(activityCounterpart({ kind: 'OPENING', fromProjectId: null, toProjectId: 'p1', orderId: null, fromProjectName: null, toProjectName: 'Site A' }, 'p1'), 'Unavailable')

// Role-safe source links: route trees decide; no detail route means plain text, never an inferred admin route.
assert.equal(canLinkRequest('ADMIN'), true)
assert.equal(canLinkRequest('STORE_KEEPER'), true)
assert.equal(canLinkRequest('EMPLOYEE'), true)
assert.equal(canLinkRequest('ACCOUNTANT'), false) // no request detail route
assert.equal(canLinkRequest(null), false) // missing session
assert.equal(canLinkOrder('ADMIN'), true) // only admins have an order detail route
assert.equal(canLinkOrder('STORE_KEEPER'), false)
assert.equal(canLinkOrder('EMPLOYEE'), false)
assert.equal(canLinkOrder('ACCOUNTANT'), false)
assert.equal(canLinkOrder(undefined), false)
assert.equal(activityRequestRoute('ADMIN', 'r1'), '/admin/requests/r1')
assert.equal(activityRequestRoute('STORE_KEEPER', 'r1'), '/store-keeper/requests/r1')
assert.equal(activityRequestRoute('EMPLOYEE', 'r1'), '/employee/requests/r1')
assert.equal(activityRequestRoute('ACCOUNTANT', 'r1'), null)
assert.equal(activityOrderRoute('ADMIN', 'o1'), '/admin/orders/o1')
assert.equal(activityOrderRoute('ACCOUNTANT', 'o1'), null)
assert.equal(activityOrderRoute('EMPLOYEE', 'o1'), null)

console.log('project hub label checks passed')
console.log('project hub section pagination checks passed')
