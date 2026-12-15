import { useLayoutEffect, useMemo } from 'react'
import { useLocation } from 'react-router-dom'

import { getPageSessionStorage, readPageSessionState, writePageSessionState, type PageSessionScope } from '@/lib/pageSessionState'
import { useAuthStore } from '@/store/authStore'

export function PageScrollRestoration() {
  const actorId = useAuthStore((state) => state.user?.id ?? '')
  const role = useAuthStore((state) => state.user?.role ?? '')
  const { pathname, key } = useLocation()
  const scope = useMemo<PageSessionScope>(() => ({ actorId, role, route: pathname, entity: 'scroll' }), [actorId, pathname, role])

  useLayoutEffect(() => {
    if (!actorId || !role || pathname === '/admin/products' || pathname === '/store-keeper/inventory' || pathname === '/admin/inventory-grid' || pathname === '/store-keeper/inventory-grid' || /^\/(admin|store-keeper)\/(products|inventory)\//.test(pathname)) return
    const storage = getPageSessionStorage()
    const saved = readPageSessionState<{ y?: unknown }>(storage, scope)?.y
    const target = typeof saved === 'number' && Number.isFinite(saved) && saved >= 0 ? saved : 0
    let scrollTimer = 0
    let stopped = false
    let observer: ResizeObserver | null = null
    let timeout = 0
    const deadline = Date.now() + 10_000
    const restore = () => {
      if (stopped || target <= 0) return
      const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
      if (maxY >= target || Date.now() > deadline) {
        window.scrollTo(0, Math.min(target, maxY))
        stopped = true
        observer?.disconnect()
        window.clearTimeout(timeout)
      }
    }
    if (target > 0) {
      observer = new ResizeObserver(restore)
      timeout = window.setTimeout(restore, 10_000)
      observer.observe(document.documentElement)
      restore()
    } else {
      window.scrollTo(0, 0)
    }
    const save = () => {
      const current = useAuthStore.getState()
      if (current.user?.id === actorId && current.user.role === role) writePageSessionState(storage, scope, { y: window.scrollY })
    }
    const cancelRestore = () => {
      if (stopped) return
      stopped = true
      observer?.disconnect()
      window.clearTimeout(timeout)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(event.key)) cancelRestore()
    }
    const handleScroll = () => {
      window.clearTimeout(scrollTimer)
      scrollTimer = window.setTimeout(save, 120)
    }
    window.addEventListener('wheel', cancelRestore, { passive: true })
    window.addEventListener('touchstart', cancelRestore, { passive: true })
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('scroll', handleScroll, { passive: true })
    window.addEventListener('pagehide', save)
    return () => {
      stopped = true
      observer?.disconnect()
      window.clearTimeout(timeout)
      window.clearTimeout(scrollTimer)
      window.removeEventListener('wheel', cancelRestore)
      window.removeEventListener('touchstart', cancelRestore)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('scroll', handleScroll)
      window.removeEventListener('pagehide', save)
      save()
    }
  }, [actorId, key, pathname, role, scope])

  return null
}
