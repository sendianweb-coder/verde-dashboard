import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { useLocation } from 'react-router-dom'

import {
  getPageSessionStateKey,
  getPageSessionStorage,
  readPageSessionState,
  removePageSessionState,
  writePageSessionState,
  type PageSessionScope,
} from '@/lib/pageSessionState'
import { useAuthStore } from '@/store/authStore'

export function usePageSessionState<T>(
  entity: string,
  initialValue: T,
  enabled = true,
  validate?: (value: unknown) => T | null,
): [T, Dispatch<SetStateAction<T>>, () => void, boolean] {
  const actorId = useAuthStore((state) => state.user?.id ?? '')
  const role = useAuthStore((state) => state.user?.role ?? '')
  const { pathname } = useLocation()
  const scope = useMemo<PageSessionScope>(() => ({ actorId, role, route: pathname, entity }), [actorId, entity, pathname, role])
  const scopeKey = getPageSessionStateKey(scope)
  const readScopeValue = useCallback(() => {
    const stored = enabled && actorId && role ? readPageSessionState<unknown>(getPageSessionStorage(), scope) : null
    if (stored === null) return { value: initialValue, restored: false }
    const value = validate ? validate(stored) : stored as T
    return value === null ? { value: initialValue, restored: false } : { value, restored: true }
  }, [actorId, enabled, initialValue, role, scope, validate])
  const [entry, setEntry] = useState(() => ({ key: scopeKey, ...readScopeValue(), skipWrite: false }))
  const scopeValue = entry.key === scopeKey ? null : readScopeValue()
  const value = entry.key === scopeKey ? entry.value : scopeValue!.value
  const restored = entry.key === scopeKey ? entry.restored : scopeValue!.restored

  useEffect(() => {
    if (!enabled || !actorId || !role) return
    if (entry.key !== scopeKey) {
      writePageSessionState(getPageSessionStorage(), scope, value)
      return
    }
    if (!entry.skipWrite) writePageSessionState(getPageSessionStorage(), scope, entry.value)
  }, [actorId, enabled, entry, role, scope, scopeKey, value, restored])

  const setValue = useCallback<Dispatch<SetStateAction<T>>>((next) => {
    setEntry((previous) => {
      const current = previous.key === scopeKey ? previous.value : readScopeValue().value
      const nextValue = typeof next === 'function' ? (next as (previous: T) => T)(current) : next
      if (previous.key === scopeKey && Object.is(nextValue, current)) return previous
      return { key: scopeKey, value: nextValue, restored: previous.key === scopeKey && previous.restored, skipWrite: false }
    })
  }, [readScopeValue, scopeKey])

  const clear = useCallback(() => {
    if (enabled) removePageSessionState(getPageSessionStorage(), scope)
    setEntry({ key: scopeKey, value: initialValue, restored: false, skipWrite: true })
  }, [enabled, initialValue, scope, scopeKey])

  return [value, setValue, clear, restored]
}
