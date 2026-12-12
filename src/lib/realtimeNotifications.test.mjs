import assert from 'node:assert/strict'

import { notifyRequestEvent, notifyWebsiteOrderEvent, requestNotificationMessage } from './realtimeNotifications.ts'

const popups = []
const navigations = []

const showToast = (message, action) => popups.push({ message, action })
const navigate = (path) => navigations.push(path)

// A persisted inbox supplies the list now; these helpers must only announce events.
notifyRequestEvent({ requestId: 'REQ-42', requester: { name: 'Maya' } }, true, showToast, 'ADMIN', navigate)
notifyRequestEvent({ requestId: 'REQ-43', status: 'APPROVED' }, false, showToast, 'STORE_KEEPER', navigate)
notifyRequestEvent({ requestId: 'REQ-44', status: 'COMPLETED' }, false, showToast, 'EMPLOYEE', navigate)
notifyRequestEvent({ action: 'UPDATED' }, false, showToast, 'EMPLOYEE', navigate)

assert.deepEqual(popups.map((popup) => popup.message), [
  'New request REQ-42 from Maya.',
  'Request REQ-43 is now approved.',
  'Request REQ-44 is now completed.',
  'Request request was updated.',
])
assert.equal(popups[3].action, undefined)
assert.deepEqual(popups.slice(0, 3).map((popup) => popup.action.label), ['View request', 'View request', 'View request'])
popups.slice(0, 3).forEach((popup) => popup.action.onClick())
assert.deepEqual(navigations, [
  '/admin/requests/REQ-42',
  '/store-keeper/requests/REQ-43',
  '/employee/requests/REQ-44',
])

const popupsBeforeSilentEvent = popups.length
notifyRequestEvent({ requestId: 'REQ-SILENT', status: 'APPROVED', notify: false }, false, showToast, 'EMPLOYEE', navigate)
assert.equal(popups.length, popupsBeforeSilentEvent, 'Silent events must not show a toast')
assert.equal(
  requestNotificationMessage({ requestId: 'REQ-45', status: 'PENDING', action: 'REAPPROVAL_REQUIRED' }, false),
  'Request REQ-45 was edited and needs re-approval.',
)

const orderToasts = []
const orderInvalidations = []
const orderNavigations = []
const showOrderToast = (message, action) => orderToasts.push({ message, action })
const navigateToOrderList = (path) => orderNavigations.push(path)
const invalidateOrders = () => orderInvalidations.push('website-orders')

notifyWebsiteOrderEvent(
  { orderId: 701, orderNumber: '701', isNew: true },
  invalidateOrders,
  'ADMIN',
  showOrderToast,
  navigateToOrderList,
)
assert.equal(orderInvalidations.length, 1, 'new orders invalidate the website-order cache')
assert.equal(orderToasts[0].message, 'New website order #701.')
assert.equal(orderToasts[0].action.label, 'View order')
orderToasts[0].action.onClick()
assert.deepEqual(orderNavigations, ['/admin/orders/701'])

notifyWebsiteOrderEvent(
  { orderId: 702, orderNumber: '702', isNew: true },
  invalidateOrders,
  'STORE_KEEPER',
  showOrderToast,
  navigateToOrderList,
)
orderToasts[1].action.onClick()
assert.deepEqual(orderNavigations, ['/admin/orders/701', '/store-keeper/orders/702'])

notifyWebsiteOrderEvent(
  { orderId: 701, orderNumber: '701', isNew: false },
  invalidateOrders,
  'STORE_KEEPER',
  showOrderToast,
  navigateToOrderList,
)
notifyWebsiteOrderEvent(
  { orderId: 702, orderNumber: '702', isNew: true },
  invalidateOrders,
  'EMPLOYEE',
  showOrderToast,
  navigateToOrderList,
)
assert.equal(orderInvalidations.length, 4, 'updates and unexpected events still refresh the cache')
assert.equal(orderToasts.length, 2, 'updates and unauthorized roles never show a new-order toast')

console.log('Realtime request and website-order cache, toast, and role checks passed')
