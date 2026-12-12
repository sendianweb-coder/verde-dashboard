import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import {
  DEVICE_NOTIFICATION_TONE_STYLES,
  DEVICE_NOTIFICATION_VIEWS,
  REALTIME_TOAST_CLASS,
  REALTIME_TOAST_DURATION_MS,
  realtimeToastDuration,
  realtimeToastOptions,
} from './notificationUi.ts'

const STATES = [
  'unsupported',
  'ios-install-required',
  'server-unavailable',
  'permission-default',
  'permission-denied',
  'permission-granted-unsubscribed',
  'key-changed',
  'subscribed',
  'error',
]
const TONES = ['positive', 'info', 'warning', 'critical', 'neutral']

test('every device state keeps its own concise status and a known tone', () => {
  assert.deepEqual(Object.keys(DEVICE_NOTIFICATION_VIEWS).sort(), [...STATES].sort())

  const labels = new Set()
  for (const state of STATES) {
    const view = DEVICE_NOTIFICATION_VIEWS[state]
    assert.ok(view.label.trim().length > 0 && view.label.length <= 34, `${state} needs a short label`)
    assert.ok(view.detail.trim().length > 0 && view.detail.length <= 140, `${state} detail stays one sentence`)
    assert.ok(TONES.includes(view.tone), `${state} has a known tone`)
    assert.equal(Boolean(view.steps), state === 'ios-install-required', `${state} only shows steps when the platform needs them`)
    labels.add(view.label)
  }
  assert.equal(labels.size, STATES.length, 'each status is unmistakable from the others')
})

test('status tone matches what the user can do, not merely what the browser allows', () => {
  assert.equal(DEVICE_NOTIFICATION_VIEWS.subscribed.tone, 'positive', 'a server-owned subscription is the only success')
  assert.equal(DEVICE_NOTIFICATION_VIEWS['permission-granted-unsubscribed'].tone, 'warning', 'permission without a saved device is not success')
  assert.equal(DEVICE_NOTIFICATION_VIEWS['key-changed'].tone, 'warning')
  assert.equal(DEVICE_NOTIFICATION_VIEWS['permission-denied'].tone, 'critical')
  assert.equal(DEVICE_NOTIFICATION_VIEWS.error.tone, 'critical')
  assert.equal(DEVICE_NOTIFICATION_VIEWS['permission-default'].tone, 'neutral', 'an untouched device is not an alarm')
})

test('device copy does not mistake action failures for a transport outage or promise delivery', () => {
  assert.doesNotMatch(DEVICE_NOTIFICATION_VIEWS.error.detail, /did not answer/i)
  assert.match(DEVICE_NOTIFICATION_VIEWS.subscribed.detail, /can arrive/i)
})

test('iOS recovery steps name the controls the platform actually shows', () => {
  const steps = DEVICE_NOTIFICATION_VIEWS['ios-install-required'].steps ?? []
  assert.ok(steps.length >= 3 && steps.length <= 4)
  assert.match(steps.join(' '), /Safari/)
  assert.match(steps.join(' '), /Add to Home Screen/)
  assert.match(steps.join(' '), /Enable notifications/)
})

test('each tone carries a bordered row and a tinted icon treatment', () => {
  for (const [tone, style] of Object.entries(DEVICE_NOTIFICATION_TONE_STYLES)) {
    assert.ok(TONES.includes(tone), `${tone} is a declared tone`)
    assert.match(style.row, /border-\S+/, `${tone} row keeps the thin border`)
    assert.match(style.row, /bg-\S+/, `${tone} row carries the tint`)
    assert.match(style.icon, /bg-\S+/, `${tone} icon sits on its own tint`)
  }
})

test('realtime toasts allow time to act and always pass the scoped class through', () => {
  assert.ok(REALTIME_TOAST_DURATION_MS.withAction > 4000, 'longer than the Sonner default when there is a target')
  assert.ok(REALTIME_TOAST_DURATION_MS.withAction > REALTIME_TOAST_DURATION_MS.withoutAction)
  assert.equal(realtimeToastDuration(true), REALTIME_TOAST_DURATION_MS.withAction)
  assert.equal(realtimeToastDuration(false), REALTIME_TOAST_DURATION_MS.withoutAction)

  const styles = readFileSync(new URL('../components/notifications/RealtimeToast.css', import.meta.url), 'utf8')
  const selectors = styles
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.endsWith('{') && !line.startsWith('@'))
  assert.ok(selectors.length > 0, 'the scoped skin exists')
  for (const selector of selectors) {
    assert.ok(selector.includes(`.${REALTIME_TOAST_CLASS}`), `no unscoped toast rule: ${selector}`)
  }
  assert.match(styles, /width: min\(356px, calc\(100vw - 32px\)\)/, 'the compact toast still fits a 320px phone')

  const navigations = []
  const action = { label: 'View order', onClick: () => navigations.push('/admin/orders/701') }

  const withAction = realtimeToastOptions(action)
  assert.equal(withAction.className, REALTIME_TOAST_CLASS)
  assert.equal(withAction.closeButton, true, 'mouse and touch users can dismiss without waiting')
  assert.equal(withAction.duration, REALTIME_TOAST_DURATION_MS.withAction)
  assert.equal(withAction.duration, Infinity, 'an actionable notification stays available until opened or dismissed')
  assert.equal(withAction.action.label, 'View order')
  assert.equal(withAction.action.onClick, action.onClick, 'the role-safe navigation handler is passed through untouched')

  const silent = realtimeToastOptions()
  assert.equal(silent.action, undefined)
  assert.equal(silent.duration, REALTIME_TOAST_DURATION_MS.withoutAction)
})
