export const PAGE_SESSION_STATE_PREFIX = 'verde:page-state:v1:'
const PRODUCTS_SCROLL_PREFIX = 'verde:products-list:scroll:'
const PAGE_SESSION_STATE_VERSION = 1
const MAX_STATE_LENGTH = 500_000
const deniedKey = /(password|passwd|passcode|secret|token|credential|authorization|proof|api.?key|imageurl)/i
const deniedAuthKey = /(?:^|[_-])auth(?:entication)?(?:$|[_-]|token|data|session)/i
const deniedFileKey = /(?:^|[_-])(?:file|files|blob|objecturl)(?:$|[_-])/i
const memoryState = new Map<string, string>()

export interface PageSessionScope {
  actorId: string
  role: string
  route: string
  entity: string
}

export type PageSessionStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> & Partial<Pick<Storage, 'key' | 'length'>>

function safeStorageValue(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || typeof value === 'boolean' || typeof value === 'number') return value
  if (typeof value === 'string') return /^(blob:|data:)/i.test(value) ? undefined : value
  if (typeof value !== 'object' || (Object.getPrototypeOf(value) !== Object.prototype && !Array.isArray(value))) return undefined
  if (seen.has(value)) return undefined
  seen.add(value)
  if (Array.isArray(value)) {
    const safe = value.map((item) => safeStorageValue(item, seen)).filter((item) => item !== undefined)
    seen.delete(value)
    return safe
  }

  const safe: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) {
    const normalizedKey = key.replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    if (deniedKey.test(key) || deniedAuthKey.test(normalizedKey) || deniedFileKey.test(normalizedKey)) continue
    const next = safeStorageValue(item, seen)
    if (next !== undefined) safe[key] = next
  }
  seen.delete(value)
  return safe
}

export function getPageSessionStateKey(scope: PageSessionScope) {
  return `${PAGE_SESSION_STATE_PREFIX}${encodeURIComponent(scope.actorId)}:${encodeURIComponent(scope.role)}:${encodeURIComponent(scope.route)}:${encodeURIComponent(scope.entity)}`
}

export function getPageSessionStorage(): PageSessionStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage
  } catch {
    return null
  }
}

export function readPageSessionState<T>(storage: PageSessionStorage | null, scope: PageSessionScope): T | null {
  const key = getPageSessionStateKey(scope)
  let raw: string | null = memoryState.get(key) ?? null
  if (raw === null) {
    try {
      raw = storage?.getItem(key) ?? null
    } catch {
      raw = null
    }
  }
  if (!raw || raw.length > MAX_STATE_LENGTH) return null

  try {
    const envelope = JSON.parse(raw) as { version?: unknown; value?: unknown }
    if (envelope.version !== PAGE_SESSION_STATE_VERSION) return null
    const value = safeStorageValue(envelope.value)
    return value === undefined ? null : value as T
  } catch {
    return null
  }
}

export function removePageSessionState(storage: PageSessionStorage | null, scope: PageSessionScope) {
  const key = getPageSessionStateKey(scope)
  memoryState.delete(key)
  try {
    storage?.removeItem(key)
  } catch {
    // A stale tab-local copy is harmless after a storage failure.
  }
}

export function writePageSessionState(storage: PageSessionStorage | null, scope: PageSessionScope, value: unknown) {
  const safeValue = safeStorageValue(value)
  if (safeValue === undefined) return
  const key = getPageSessionStateKey(scope)
  const raw = JSON.stringify({ version: PAGE_SESSION_STATE_VERSION, value: safeValue })
  if (raw.length > MAX_STATE_LENGTH) {
    removePageSessionState(storage, scope)
    return
  }
  memoryState.set(key, raw)
  try {
    storage?.setItem(key, raw)
  } catch {
    try {
      storage?.removeItem(key)
    } catch {
      // Keep the current-tab copy in memory when sessionStorage is unavailable.
    }
  }
}

export function clearPageSessionState(storage: PageSessionStorage | null = getPageSessionStorage()) {
  memoryState.clear()
  if (!storage) return
  try {
    if (!storage.key || typeof storage.length !== 'number') return
    for (let index = storage.length - 1; index >= 0; index--) {
      const key = storage.key(index)
      if (key?.startsWith(PAGE_SESSION_STATE_PREFIX) || key?.startsWith(PRODUCTS_SCROLL_PREFIX)) storage.removeItem(key)
    }
  } catch {
    // Account changes still clear the in-memory copy if sessionStorage is unavailable.
  }
}
