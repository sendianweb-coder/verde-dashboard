import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

import {
  derivePushUiState,
  hashPushEndpoint,
  isPushDeviceState,
  isPushSupported,
  isSafeInternalPath,
  loginReturnPath,
  requiresIosHomeScreenApp,
  shouldUnsubscribeForAccountSwitch,
  urlBase64ToUint8Array,
} from './push.ts'

const base = {
  supported: true,
  iosInstallRequired: false,
  serverUnavailable: false,
  permission: 'default',
  browserSubscription: false,
  ownedByCurrentUser: false,
  error: false,
}

test('permission alone is not success; the server-owned subscription must exist', () => {
  assert.equal(derivePushUiState(base), 'permission-default')
  assert.equal(derivePushUiState({ ...base, permission: 'granted' }), 'permission-granted-unsubscribed')
  assert.equal(
    derivePushUiState({ ...base, permission: 'granted', browserSubscription: true }),
    'permission-granted-unsubscribed',
    'a browser subscription the server does not own is not success',
  )
  assert.equal(
    derivePushUiState({ ...base, permission: 'granted', browserSubscription: true, ownedByCurrentUser: true }),
    'subscribed',
  )
  assert.equal(derivePushUiState({ ...base, permission: 'denied' }), 'permission-denied')
  assert.equal(derivePushUiState({ ...base, serverUnavailable: true }), 'server-unavailable')
  assert.equal(derivePushUiState({ ...base, permission: 'granted', browserSubscription: true, ownedByCurrentUser: true, keyMismatch: true }), 'key-changed', 'key rotation cannot look like a working device')
  assert.equal(derivePushUiState({ ...base, error: true }), 'error')
  assert.equal(derivePushUiState({ ...base, supported: false }), 'unsupported')
  assert.equal(derivePushUiState({ ...base, iosInstallRequired: true }), 'ios-install-required')
  assert.equal(derivePushUiState({ ...base, supported: false, iosInstallRequired: true }), 'ios-install-required', 'ordinary iOS tabs hide Push APIs until Home Screen installation')
})

test('support and iOS Home Screen requirements are explicit capabilities', () => {
  const capabilities = { hasServiceWorker: true, hasPushManager: true, hasNotification: true, isSecureContext: true }
  assert.equal(isPushSupported(capabilities), true)
  for (const key of Object.keys(capabilities)) {
    assert.equal(isPushSupported({ ...capabilities, [key]: false }), false, `${key} is required`)
  }
  assert.equal(requiresIosHomeScreenApp({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2)', maxTouchPoints: 5, standalone: false }), true)
  assert.equal(requiresIosHomeScreenApp({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2)', maxTouchPoints: 5, standalone: true }), false)
  assert.equal(requiresIosHomeScreenApp({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0, standalone: false }), false)
})

test('VAPID key conversion and endpoint hashing match the server', async () => {
  const key = Buffer.from([4, ...new Array(64).fill(1)]).toString('base64url')
  assert.equal(urlBase64ToUint8Array(key).length, 65)
  const endpoint = 'https://fcm.googleapis.com/fcm/send/abc:def'
  assert.equal(await hashPushEndpoint(endpoint), createHash('sha256').update(endpoint).digest('hex'))
})

test('safe internal paths block external, protocol-relative and encoded targets', () => {
  const origin = 'https://app.verde.test'
  for (const path of ['/admin/orders/912', '/store-keeper/requests/REQ-000001', '/employee/requests/REQ-000001', '/accounts', '/login']) {
    assert.equal(isSafeInternalPath(path, origin), true, path)
  }
  for (const path of [
    'https://evil.test/admin',
    '//evil.test/admin',
    '/\\evil.test',
    '/%2f%2fevil.test',
    '/%5cevil.test',
    '/api/v1/orders',
    '/admin/../../api',
    'javascript:alert(1)',
    '',
  ]) {
    assert.equal(isSafeInternalPath(path, origin), false, path)
  }
})

test('login return paths preserve safe notification targets and reject redirects or login loops', () => {
  assert.equal(loginReturnPath('/admin/orders/912', 'https://verde.test'), '/admin/orders/912')
  assert.equal(loginReturnPath('/employee/requests/REQ-000001?tab=activity', 'https://verde.test'), '/employee/requests/REQ-000001?tab=activity')
  for (const value of [null, '//evil.test', 'https://evil.test/admin', '/login', '/login?next=/admin', '/api/v1/orders']) {
    assert.equal(loginReturnPath(value, 'https://verde.test'), null)
  }
})

test('account switches unsubscribe the previous binding; the same account keeps it', () => {
  const state = { enabled: true, userId: 'u-1' }
  assert.equal(shouldUnsubscribeForAccountSwitch(state, 'u-2'), true)
  assert.equal(shouldUnsubscribeForAccountSwitch(state, 'u-1'), false)
  assert.equal(shouldUnsubscribeForAccountSwitch({ ...state, enabled: false }, 'u-2'), false)
  assert.equal(shouldUnsubscribeForAccountSwitch({ ...state, userId: null }, 'u-2'), false)
  assert.equal(shouldUnsubscribeForAccountSwitch(null, 'u-2'), false)
})

test('device state is validated before the worker trusts it', () => {
  const state = { version: 1, enabled: true, userId: 'u-1', endpointHash: 'a'.repeat(64), updatedAt: new Date().toISOString() }
  assert.equal(isPushDeviceState(state), true)
  assert.equal(isPushDeviceState({ ...state, enabled: 'yes' }), false)
  assert.equal(isPushDeviceState({ ...state, version: 2 }), false)
  assert.equal(isPushDeviceState(null), false)
})

test('failed sign-out revocation stays disabled locally and retains enough state to retry', async () => {
  let state = { version: 1, enabled: true, userId: 'u-1', endpointHash: 'a'.repeat(64), updatedAt: 'x' }
  const source = readFileSync(new URL('./pushSession.ts', import.meta.url), 'utf8')
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  const exported = {}
  runInNewContext(output, {
    exports: exported,
    navigator: { serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => null } }) } },
    require: (path) => path.includes('push.api')
      ? { disablePushSubscription: async () => { throw new Error('offline') } }
      : {
          readPushDeviceState: async () => state,
          setPushDeviceState: async (next) => { state = { ...state, ...next }; return state },
          hashPushEndpoint: async () => 'a'.repeat(64),
        },
  })
  assert.equal((await exported.revokePushForSignOut('u-1')).serverRevoked, false)
  assert.equal(state.enabled, false)
  assert.equal(state.userId, 'u-1')
  assert.equal(state.endpointHash, 'a'.repeat(64), 'retain the revocation handle until the server confirms removal')
})

const workerSource = readFileSync(new URL('../../../public/sw.js', import.meta.url), 'utf8')

function loadWorker(state = null) {
  const handlers = new Map()
  const shown = []
  const opened = []
  const messages = []
  const navigated = []
  const focused = []
  const deleted = []
  let windows = []

  runInNewContext(workerSource, {
    self: {
      location: { origin: 'https://verde.test' },
      addEventListener: (name, handler) => handlers.set(name, handler),
      registration: { showNotification: async (title, options) => { shown.push({ title, options }) } },
      clients: {
        matchAll: async () => windows,
        openWindow: async (url) => { opened.push(url) },
      },
    },
    URL,
    console,
    caches: {
      open: async () => ({
        match: async () => (state ? { json: async () => state } : undefined),
      }),
      keys: async () => ['verde-shell-v0', 'verde-shell-v1', 'verde-push-state-v1', 'other'],
      delete: async (name) => { deleted.push(name) },
    },
    Response: class Response {
      constructor(body) { this.body = body }
      async json() { return JSON.parse(this.body) }
    },
  })

  return {
    handlers,
    shown,
    opened,
    messages,
    navigated,
    focused,
    deleted,
    setWindows: (value) => { windows = value },
    client: () => ({
      url: 'https://verde.test/admin/dashboard',
      focus: async () => { focused.push(true) },
      navigate: async (url) => { navigated.push(url) },
      postMessage: (message) => { messages.push(message) },
    }),
  }
}

const runEvent = async (handler, event) => {
  let pending
  handler({ ...event, waitUntil: (promise) => { pending = promise } })
  await pending
}

test('push always displays a generic notification and opens only an allowlisted path', async () => {
  const worker = loadWorker({ version: 1, enabled: true, userId: 'u-1', endpointHash: 'a'.repeat(64), updatedAt: 'x' })
  await runEvent(worker.handlers.get('push'), {
    data: { json: () => ({ eventId: 'order:912:created', title: 'Verde', body: 'A new website order is available.', url: '/admin/orders/912' }) },
  })
  assert.equal(worker.shown.length, 1)
  assert.equal(worker.shown[0].title, 'Verde')
  assert.equal(worker.shown[0].options.body, 'A new website order is available.')
  assert.equal(worker.shown[0].options.tag, 'verde-order:912:created', 'stable tag coalesces retries')
  assert.equal(worker.shown[0].options.data.url, '/admin/orders/912')

  // Safe fallback: malformed or empty payload still shows a visible generic notification.
  await runEvent(worker.handlers.get('push'), { data: { json: () => { throw new Error('bad json') } } })
  assert.equal(worker.shown.length, 2)
  assert.equal(worker.shown[1].title, 'Verde')
  assert.equal(worker.shown[1].options.body, 'You have a new notification in Verde.')
  assert.equal(worker.shown[1].options.data.url, '/login')

  await runEvent(worker.handlers.get('push'), { data: { json: () => null } })
  assert.equal(worker.shown.length, 3)
  assert.equal(worker.shown[2].options.body, 'You have a new notification in Verde.')

  // Unsafe targets never reach the notification data.
  await runEvent(worker.handlers.get('push'), {
    data: { json: () => ({ eventId: 'e-1', title: 'Verde', body: 'Generic', url: 'https://evil.test/admin' }) },
  })
  assert.equal(worker.shown[3].options.data.url, '/login')
})

test('a locally disabled device still shows the required notification but does not deep-link', async () => {
  const worker = loadWorker({ version: 1, enabled: false, userId: null, endpointHash: null, updatedAt: 'x' })
  await runEvent(worker.handlers.get('push'), {
    data: { json: () => ({ eventId: 'e-2', title: 'Verde', body: 'Generic', url: '/admin/orders/1' }) },
  })
  assert.equal(worker.shown.length, 1, 'Safari policy: a received push is still displayed')
  assert.equal(worker.shown[0].options.data.url, '/login')
})

test('notification click focuses an existing same-origin app or opens an allowlisted route', async () => {
  const worker = loadWorker({ version: 1, enabled: true, userId: 'u-1', endpointHash: 'a'.repeat(64), updatedAt: 'x' })
  const client = worker.client()
  worker.setWindows([client])
  let closed = false
  await runEvent(worker.handlers.get('notificationclick'), {
    notification: { close: () => { closed = true }, data: { url: '/admin/orders/912' } },
  })
  assert.equal(closed, true)
  assert.deepEqual(worker.focused, [true])
  assert.deepEqual(worker.navigated, ['https://verde.test/admin/orders/912'])

  await runEvent(worker.handlers.get('notificationclick'), {
    notification: { close: () => undefined, data: { url: 'https://evil.test/admin' } },
  })
  assert.equal(worker.navigated.at(-1), 'https://verde.test/login')

  worker.setWindows([])
  await runEvent(worker.handlers.get('notificationclick'), {
    notification: { close: () => undefined, data: { url: '/store-keeper/orders/5' } },
  })
  assert.equal(worker.opened.at(-1), 'https://verde.test/store-keeper/orders/5')
})

test('activation cleans only shell caches, never the push opt-in state', async () => {
  const worker = loadWorker(null)
  await runEvent(worker.handlers.get('activate'), {})
  assert.deepEqual(worker.deleted, ['verde-shell-v0'])
})
