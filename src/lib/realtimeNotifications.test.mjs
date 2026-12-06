import assert from 'node:assert/strict'

import { notifyRequestEvent, requestNotificationMessage } from './realtimeNotifications.ts'

const notifications = []
const popups = []
const navigations = []
let unreadCount = 0

const pushNotification = (notification) => {
  notifications.unshift(notification)
  if (!notification.read) unreadCount += 1
}
const showToast = (message, action) => popups.push({ message, action })
const navigate = (path) => navigations.push(path)

// A connection becoming ready has no request event, so it cannot create a popup or unread item.
assert.equal(popups.length, 0)
assert.equal(unreadCount, 0)

notifyRequestEvent({ requestId: 'REQ-42', requester: { name: 'Maya' } }, true, pushNotification, showToast, 'ADMIN', navigate)
notifyRequestEvent({ requestId: 'REQ-43', status: 'APPROVED' }, false, pushNotification, showToast, 'STORE_KEEPER', navigate)
notifyRequestEvent({ requestId: 'REQ-44', status: 'COMPLETED' }, false, pushNotification, showToast, 'EMPLOYEE', navigate)
notifyRequestEvent({ action: 'UPDATED' }, false, pushNotification, showToast, 'EMPLOYEE', navigate)

assert.equal(notifications.length, 4)
assert.equal(unreadCount, 4)
assert.deepEqual(popups.map((popup) => popup.message), notifications.toReversed().map((notification) => notification.message))
assert.equal(popups[0].message, 'New request REQ-42 from Maya.')
assert.equal(popups[1].message, 'Request REQ-43 is now approved.')
assert.equal(popups[2].message, 'Request REQ-44 is now completed.')
assert.equal(popups[3].message, 'Request request was updated.')
assert.deepEqual(notifications.map((notification) => notification.link), [
  undefined,
  '/employee/requests/REQ-44',
  '/store-keeper/requests/REQ-43',
  '/admin/requests/REQ-42',
])
assert.equal(popups[3].action, undefined)
assert.deepEqual(popups.slice(0, 3).map((popup) => popup.action.label), ['View request', 'View request', 'View request'])
popups.slice(0, 3).forEach((popup) => popup.action.onClick())
assert.deepEqual(navigations, [
  '/admin/requests/REQ-42',
  '/store-keeper/requests/REQ-43',
  '/employee/requests/REQ-44',
])
assert.equal(popups.length, notifications.length)

const notificationsBeforeSilentEvent = notifications.length
const popupsBeforeSilentEvent = popups.length
const unreadBeforeSilentEvent = unreadCount
notifyRequestEvent(
  { requestId: 'REQ-SILENT', status: 'APPROVED', notify: false },
  false,
  pushNotification,
  showToast,
  'EMPLOYEE',
  navigate,
)
assert.equal(notifications.length, notificationsBeforeSilentEvent, 'Silent events must not add unread notifications')
assert.equal(popups.length, notificationsBeforeSilentEvent, 'Silent events must not show a toast')
assert.equal(unreadCount, unreadBeforeSilentEvent, 'Silent events must not change the unread badge')
assert.equal(
  requestNotificationMessage({ requestId: 'REQ-45', status: 'PENDING', action: 'REAPPROVAL_REQUIRED' }, false),
  'Request REQ-45 was edited and needs re-approval.',
)

console.log('Realtime request notification popup, unread, silent, and link checks passed')
