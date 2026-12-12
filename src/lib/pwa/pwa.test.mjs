import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'

import { detectIos, getInstallState, getInstallSteps } from './install.ts'
import { shouldRegisterServiceWorker } from './serviceWorker.ts'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'
// iPadOS 13+ reports a desktop macOS user agent.
const IPAD_DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
const DESKTOP_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'

test('a normal application build changes the worker revision without enabling automatic activation', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'verde-pwa-build-'))
  try {
    const dist = join(cwd, 'dist')
    mkdirSync(join(dist, 'icons'), { recursive: true })
    for (const file of ['index.html', 'offline.html', 'manifest.webmanifest', 'icons/icon-192.png']) {
      writeFileSync(join(dist, file), file)
    }
    writeFileSync(join(dist, 'sw.js'), '// SKIP_WAITING only after user action\n')
    const stamp = () => execFileSync(process.execPath, [fileURLToPath(new URL('../../../scripts/stampPwaBuild.mjs', import.meta.url))], { cwd, stdio: 'pipe' })
    stamp()
    const first = readFileSync(join(dist, 'sw.js'), 'utf8')
    stamp()
    assert.equal(readFileSync(join(dist, 'sw.js'), 'utf8'), first, 'identical builds have identical worker bytes')
    writeFileSync(join(dist, 'index.html'), 'new hashed JavaScript entry')
    stamp()
    const changed = readFileSync(join(dist, 'sw.js'), 'utf8')
    assert.notEqual(changed, first, 'JS/CSS deployments trigger worker update detection')
    assert.equal((changed.match(/Verde build revision:/g) ?? []).length, 1)
    assert.equal(changed.includes('skipWaiting()'), false)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('standalone display always reports the app as installed, even with a prompt or iOS UA', () => {
  assert.equal(getInstallState({ standalone: true, promptAvailable: true, userAgent: ANDROID, maxTouchPoints: 5 }), 'installed')
  assert.equal(getInstallState({ standalone: true, promptAvailable: false, userAgent: IPHONE, maxTouchPoints: 5 }), 'installed')
})

test('a captured install prompt is preferred over manual instructions', () => {
  assert.equal(getInstallState({ standalone: false, promptAvailable: true, userAgent: ANDROID, maxTouchPoints: 5 }), 'prompt')
})

test('iPhone and touch-only iPad fall back to Add to Home Screen instructions', () => {
  assert.equal(getInstallState({ standalone: false, promptAvailable: false, userAgent: IPHONE, maxTouchPoints: 5 }), 'ios-manual')
  assert.equal(getInstallState({ standalone: false, promptAvailable: false, userAgent: IPAD_DESKTOP_UA, maxTouchPoints: 5 }), 'ios-manual')
  assert.equal(detectIos(IPAD_DESKTOP_UA, 5), true)
  // The same macOS user agent on a pointer device is not an iPad.
  assert.equal(detectIos(IPAD_DESKTOP_UA, 0), false)
  assert.equal(getInstallState({ standalone: false, promptAvailable: false, userAgent: DESKTOP_MAC, maxTouchPoints: 0 }), 'manual')
  assert.match(getInstallSteps('ios-manual').join(' '), /Add to Home Screen/)
})

test('install steps are only offered when the user has to act manually', () => {
  assert.deepEqual(getInstallSteps('installed'), [])
  assert.deepEqual(getInstallSteps('prompt'), [])
  assert.ok(getInstallSteps('manual').length > 0)
})

test('worker bypasses APIs and mutations and only removes its own old caches', async () => {
  const handlers = new Map()
  const deleted = []
  runInNewContext(readFileSync(new URL('../../../public/sw.js', import.meta.url), 'utf8'), {
    self: { location: { origin: 'https://verde.test' }, addEventListener: (name, handler) => handlers.set(name, handler) },
    URL,
    caches: {
      keys: async () => ['verde-shell-v0', 'verde-shell-v1', 'other-app-assets'],
      delete: async (name) => { deleted.push(name) },
    },
  })
  let activation
  handlers.get('activate')({ waitUntil: (promise) => { activation = promise } })
  await activation
  assert.deepEqual(deleted, ['verde-shell-v0'])
  for (const [url, method, mode] of [
    ['https://verde.test/api/v1/orders', 'GET', 'navigate'],
    ['https://verde.test/admin/requests', 'POST', 'navigate'],
    ['https://api.verde.test/api/v1/orders', 'GET', 'cors'],
  ]) {
    let handled = false
    handlers.get('fetch')({ request: { url, method, mode }, respondWith: () => { handled = true } })
    assert.equal(handled, false, `${method} ${url} must bypass the worker`)
  }
})

test('the worker is registered only for a production build on a secure origin', () => {
  const secure = { isProduction: true, protocol: 'https:', hostname: 'verde-qatar.com', hasServiceWorker: true }
  assert.equal(shouldRegisterServiceWorker(secure), true)
  assert.equal(shouldRegisterServiceWorker({ ...secure, protocol: 'http:', hostname: 'localhost' }), true)
  assert.equal(shouldRegisterServiceWorker({ ...secure, protocol: 'http:', hostname: '127.0.0.1' }), true)
  // Plain HTTP on a real host cannot own a worker, and neither can the dev server.
  assert.equal(shouldRegisterServiceWorker({ ...secure, protocol: 'http:', hostname: 'verde-qatar.com' }), false)
  assert.equal(shouldRegisterServiceWorker({ ...secure, isProduction: false }), false)
  assert.equal(shouldRegisterServiceWorker({ ...secure, hasServiceWorker: false }), false)
})
