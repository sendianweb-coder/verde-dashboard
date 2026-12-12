/**
 * Pure device-notification helpers shared by the UI and the Node self-check.
 *
 * Push state is deliberately device-scoped and separate from sessionStorage: the service
 * worker has no access to the session store and must be able to suppress deep links after
 * an explicit sign-out or disable. A small Cache API record is the window/SW handshake.
 */
export const PUSH_STATE_CACHE = 'verde-push-state-v1'
export const PUSH_STATE_PATH = '/__verde_push_state'
export const PUSH_STATE_VERSION = 1
export const LOGIN_RETURN_PATH_KEY = 'verde-login-return-path'

export const ALLOWED_APP_PATH_PREFIXES = ['/admin', '/store-keeper', '/employee', '/accounts', '/login'] as const

export type PushDeviceUiState =
  | 'unsupported'
  | 'ios-install-required'
  | 'server-unavailable'
  | 'permission-default'
  | 'permission-denied'
  | 'permission-granted-unsubscribed'
  | 'key-changed'
  | 'subscribed'
  | 'error'

export interface PushDeviceState {
  version: 1
  enabled: boolean
  userId: string | null
  endpointHash: string | null
  updatedAt: string
}

export interface PushUiInput {
  supported: boolean
  iosInstallRequired: boolean
  serverUnavailable: boolean
  permission: NotificationPermission | 'unsupported'
  browserSubscription: boolean
  ownedByCurrentUser: boolean
  keyMismatch?: boolean
  error: boolean
}

/**
 * Permission alone is never "subscribed": the browser subscription must exist, belong to
 * this account on the server, and the server must have a configured sender.
 */
export function derivePushUiState(input: PushUiInput): PushDeviceUiState {
  if (input.iosInstallRequired) return 'ios-install-required'
  if (!input.supported) return 'unsupported'
  if (input.serverUnavailable) return 'server-unavailable'
  if (input.permission === 'denied') return 'permission-denied'
  if (input.keyMismatch) return 'key-changed'
  if (input.error) return 'error'
  if (input.permission === 'granted') {
    return input.browserSubscription && input.ownedByCurrentUser ? 'subscribed' : 'permission-granted-unsubscribed'
  }
  if (input.permission === 'default') return 'permission-default'
  return 'unsupported'
}

export function isPushSupported(context: {
  hasServiceWorker: boolean
  hasPushManager: boolean
  hasNotification: boolean
  isSecureContext: boolean
}): boolean {
  return context.hasServiceWorker && context.hasPushManager && context.hasNotification && context.isSecureContext
}

/** iOS/iPadOS only exposes Web Push inside an installed Home Screen web app. */
export function requiresIosHomeScreenApp(input: {
  userAgent: string
  maxTouchPoints: number
  standalone: boolean
}): boolean {
  const ios = /iphone|ipod|ipad/i.test(input.userAgent) || (/macintosh/i.test(input.userAgent) && input.maxTouchPoints > 1)
  return ios && !input.standalone
}

/** PushManager accepts a BufferSource; the server only exposes a URL-safe base64 key. */
export function urlBase64ToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (value.length % 4)) % 4)
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index)
  return bytes
}

/** SHA-256 hex of the exact endpoint, matching the server's unique lookup key. */
export async function hashPushEndpoint(endpoint: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) throw new Error('This browser cannot verify the notification subscription')
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(endpoint))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

const hasControlCharacter = (value: string): boolean =>
  Array.from(value).some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)

const isAllowedPath = (pathname: string): boolean =>
  ALLOWED_APP_PATH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))

/**
 * The worker validates the same shape before opening a notification target; this second
 * check covers the in-app navigation message. Protocol-relative, encoded and external
 * targets are rejected.
 */
export function isSafeInternalPath(raw: string, origin: string): boolean {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 512) return false
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\') || hasControlCharacter(raw)) return false

  let decoded: string
  try {
    decoded = decodeURIComponent(raw)
  } catch {
    return false
  }
  if (!decoded.startsWith('/') || decoded.startsWith('//') || decoded.includes('\\')) return false

  let url: URL
  try {
    url = new URL(raw, origin)
  } catch {
    return false
  }
  return url.origin === origin && isAllowedPath(url.pathname)
}

/** Preserve a notification destination through session expiry without creating an open redirect. */
export function loginReturnPath(value: unknown, origin: string): string | null {
  if (typeof value !== 'string' || !isSafeInternalPath(value, origin)) return null
  const path = new URL(value, origin).pathname
  return path === '/login' || path.startsWith('/login/') ? null : value
}

/** A different signed-in account must not inherit this browser's previous push binding. */
export function shouldUnsubscribeForAccountSwitch(
  state: Pick<PushDeviceState, 'enabled' | 'userId'> | null,
  userId: string,
): boolean {
  return Boolean(state?.enabled && state.userId && state.userId !== userId)
}

export function isPushDeviceState(value: unknown): value is PushDeviceState {
  const candidate = value as Partial<PushDeviceState> | null
  return Boolean(
    candidate &&
      candidate.version === PUSH_STATE_VERSION &&
      typeof candidate.enabled === 'boolean' &&
      (candidate.userId === null || typeof candidate.userId === 'string') &&
      (candidate.endpointHash === null || typeof candidate.endpointHash === 'string') &&
      typeof candidate.updatedAt === 'string',
  )
}

/** Window and service worker share this cache; it is separate from the shell offline cache. */
export async function readPushDeviceState(): Promise<PushDeviceState | null> {
  if (typeof caches === 'undefined') return null
  try {
    const cache = await caches.open(PUSH_STATE_CACHE)
    const response = await cache.match(PUSH_STATE_PATH)
    if (!response) return null
    const parsed: unknown = await response.json()
    return isPushDeviceState(parsed) ? parsed : null
  } catch {
    return null
  }
}

export async function writePushDeviceState(state: PushDeviceState): Promise<void> {
  if (typeof caches === 'undefined') return
  try {
    const cache = await caches.open(PUSH_STATE_CACHE)
    await cache.put(
      PUSH_STATE_PATH,
      new Response(JSON.stringify(state), { headers: { 'Content-Type': 'application/json' } }),
    )
  } catch {
    // A browser that blocks Cache Storage still keeps the worker's click gate closed.
  }
}

export async function setPushDeviceState(input: { enabled: boolean; userId: string | null; endpointHash: string | null }): Promise<PushDeviceState> {
  const state: PushDeviceState = {
    version: PUSH_STATE_VERSION,
    enabled: input.enabled,
    userId: input.userId,
    endpointHash: input.endpointHash,
    updatedAt: new Date().toISOString(),
  }
  await writePushDeviceState(state)
  return state
}
