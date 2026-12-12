import assert from 'node:assert/strict'
import { test } from 'node:test'

import { notificationRoute, unreadBadgeLabel } from './notifications.ts'

const requestRecord = { resourceType: 'request', resourceId: 'REQ-000042' }
const orderRecord = { resourceType: 'website-order', resourceId: '9800001' }

test('request notifications use only role-safe request routes', () => {
  assert.equal(notificationRoute('ADMIN', requestRecord), '/admin/requests/REQ-000042')
  assert.equal(notificationRoute('SUPER_ADMIN', requestRecord), '/admin/requests/REQ-000042')
  assert.equal(notificationRoute('STORE_KEEPER', requestRecord), '/store-keeper/requests/REQ-000042')
  assert.equal(notificationRoute('EMPLOYEE', requestRecord), '/employee/requests/REQ-000042')
  assert.equal(notificationRoute('ACCOUNTANT', requestRecord), null, 'a role without a request screen gets no link')
  assert.equal(notificationRoute(null, requestRecord), null)
})

test('order notifications never expose an order route to a role that lacks one', () => {
  assert.equal(notificationRoute('ADMIN', orderRecord), '/admin/orders/9800001')
  assert.equal(notificationRoute('SUPER_ADMIN', orderRecord), '/admin/orders/9800001')
  assert.equal(notificationRoute('STORE_KEEPER', orderRecord), '/store-keeper/orders/9800001')
  assert.equal(notificationRoute('EMPLOYEE', orderRecord), null)
  assert.equal(notificationRoute('ACCOUNTANT', orderRecord), null)
})

test('records without a known target degrade to plain text', () => {
  assert.equal(notificationRoute('ADMIN', { resourceType: 'request', resourceId: null }), null)
  assert.equal(notificationRoute('ADMIN', { resourceType: null, resourceId: '9800001' }), null)
  assert.equal(notificationRoute('ADMIN', { resourceType: 'unknown', resourceId: '1' }), null)
})

test('the unread badge stays bounded and hides zero', () => {
  assert.equal(unreadBadgeLabel(0), null)
  assert.equal(unreadBadgeLabel(-3), null)
  assert.equal(unreadBadgeLabel(Number.NaN), null)
  assert.equal(unreadBadgeLabel(1), '1')
  assert.equal(unreadBadgeLabel(99), '99')
  assert.equal(unreadBadgeLabel(100), '99+')
})

console.log('Notification route safety and badge checks passed')
