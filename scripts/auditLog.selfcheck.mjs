import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  buildAuditLogParams,
  formatAuditAction,
  formatAuditEntity,
  formatAuditOutcome,
  formatAuditTimestamp,
  getSafeAuditDetails,
  groupAuditEntries,
  readAuditFilters,
  writeAuditFilters,
} from '../src/lib/auditLog.ts'

const defaults = {
  view: 'business',
  actorId: '',
  module: '',
  action: '',
  outcome: '',
  from: '',
  to: '',
  page: 1,
  limit: 20,
}

test('audit filters are bounded and limited to supported page sizes', () => {
  const filters = readAuditFilters(new URLSearchParams(`actorId=${'a'.repeat(140)}&module=Project&page=0&limit=999`))
  assert.equal(filters.actorId.length, 120)
  assert.equal(filters.page, 1)
  assert.equal(filters.limit, 20)
  assert.equal(filters.view, 'business')
  assert.deepEqual(buildAuditLogParams({ ...filters, actorId: '  user-7  ', module: ' Project ' }), {
    view: 'business',
    page: 1,
    limit: 20,
    actorId: 'user-7',
    module: 'Project',
    action: undefined,
    outcome: undefined,
    from: undefined,
    to: undefined,
  })

  const roundTrip = readAuditFilters(writeAuditFilters({ ...defaults, actorId: 'user-7', module: 'Project', page: 3, limit: 50 }))
  assert.deepEqual(roundTrip, { ...defaults, actorId: 'user-7', module: 'Project', page: 3, limit: 50 })
})

test('security view, outcome and date filters survive the URL round trip', () => {
  const filters = readAuditFilters(
    new URLSearchParams('view=security&outcome=failure&action=LOGIN_FAILED&from=2027-03-01&to=2027-03-02&page=2'),
  )
  assert.deepEqual(filters, {
    ...defaults,
    view: 'security',
    action: 'LOGIN_FAILED',
    outcome: 'FAILURE',
    from: '2027-03-01',
    to: '2027-03-02',
    page: 2,
  })
  assert.equal(readAuditFilters(writeAuditFilters(filters)).view, 'security')

  // Invalid values fall back instead of being forwarded to the API.
  assert.equal(readAuditFilters(new URLSearchParams('view=everything')).view, 'business')
  assert.equal(readAuditFilters(new URLSearchParams('outcome=MAYBE')).outcome, '')
  assert.equal(readAuditFilters(new URLSearchParams('from=01-03-2027')).from, '')
  assert.deepEqual(buildAuditLogParams({ ...defaults, from: 'not-a-date' }).from, undefined)
})

test('audit labels stay readable and Qatar dates group by Qatar calendar day', () => {
  assert.equal(formatAuditAction('STATUS_CHANGE'), 'Changed status')
  assert.equal(formatAuditAction('FUTURE_ACTION_KIND'), 'Future Action Kind')
  assert.equal(formatAuditAction('LOGIN_FAILED'), 'Sign-in failed')
  assert.equal(formatAuditEntity('InternalRequest'), 'Internal Request')
  assert.equal(formatAuditOutcome('SUCCESS'), 'Succeeded')
  assert.equal(formatAuditOutcome('FAILURE'), 'Failed')
  assert.equal(formatAuditOutcome(null), null)
  assert.match(formatAuditTimestamp('2027-02-28T21:15:00Z'), /Mar 1, 2027, 00:15 Qatar time/)

  const groups = groupAuditEntries([
    { id: '1', createdAt: '2027-02-28T21:00:00Z' },
    { id: '2', createdAt: '2027-02-28T22:00:00Z' },
    { id: '3', createdAt: '2027-02-28T19:00:00Z' },
  ])
  assert.deepEqual(groups.map(({ label, entries }) => [label, entries.length]), [
    ['Mar 1, 2027', 2],
    ['Feb 28, 2027', 1],
  ])
})

test('audit details expose only reviewed, safe metadata fields', () => {
  assert.deepEqual(getSafeAuditDetails({
    from: 'PENDING',
    to: 'APPROVED',
    section: 'accounting',
    version: 4,
    mode: 'CONFIRM_APPROVED_ONLY',
    credentials: { password: 'never show' },
    before: { apiKey: 'never show' },
    note: 'free-form text is hidden',
  }), [
    { label: 'Previous status', value: 'Pending' },
    { label: 'New status', value: 'Approved' },
    { label: 'Settings area', value: 'Accounting' },
    { label: 'Pickup mode', value: 'Confirm approved items' },
    { label: 'Settings version', value: '4' },
  ])
  assert.deepEqual(getSafeAuditDetails({ to: 'free-form secret', credentials: 'hidden' }), [])
  assert.deepEqual(getSafeAuditDetails({ section: '__proto__' }), [])
  assert.equal(typeof formatAuditAction('__proto__'), 'string')
})

test('account and sync diffs render readable values and hide redacted ones', () => {
  assert.deepEqual(getSafeAuditDetails({
    before: { name: 'Ada', role: 'ADMIN', isActive: true, email: 'ada@example.test' },
    after: { name: 'Ada Lovelace', role: 'SUPER_ADMIN', isActive: false, email: 'ada@example.test' },
  }), [
    { label: 'Name', value: 'Ada → Ada Lovelace' },
    { label: 'Role', value: 'ADMIN → SUPER_ADMIN' },
    { label: 'Active account', value: 'Yes → No' },
  ])

  // A redacted password field is shown as hidden, never as its value.
  assert.deepEqual(getSafeAuditDetails({ before: { password: '[redacted]' }, after: { password: '[redacted]' } }), [])
  assert.deepEqual(getSafeAuditDetails({ changedFields: ['sku', 'price', 'sku'] }), [
    { label: 'Fields changed (2)', value: 'sku, price' },
  ])
  assert.deepEqual(getSafeAuditDetails({ operation: 'UPDATE', syncStatus: 'SYNCED' }), [
    { label: 'Sync operation', value: 'UPDATE' },
    { label: 'Sync status', value: 'SYNCED' },
  ])
})
