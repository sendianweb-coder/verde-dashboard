import { lazy, Suspense } from 'react'
import { useLocation } from 'react-router-dom'

import { AppShell } from '@/components/layout/AppShell'
import { AppErrorBoundary } from '@/components/shared/AppErrorBoundary'
import { RouteLoadingFallback } from '@/components/shared/RouteLoadingFallback'

const InventoryGridPage = lazy(() =>
  import('@/pages/shared/InventoryGridPage').then((module) => ({
    default: module.InventoryGridPage,
  })),
)

const InventoryImportPage = lazy(() =>
  import('@/pages/admin/InventoryImportPage').then((module) => ({
    default: module.InventoryImportPage,
  })),
)

export function AppShellErrorBoundaryRoute() {
  const location = useLocation()

  return (
    <AppErrorBoundary resetKey={location.pathname}>
      <AppShell />
    </AppErrorBoundary>
  )
}

export function LazyInventoryGridRoute() {
  return (
    <Suspense fallback={<RouteLoadingFallback label="Loading inventory grid..." />}>
      <InventoryGridPage />
    </Suspense>
  )
}

export function LazyInventoryImportRoute() {
  return (
    <Suspense fallback={<RouteLoadingFallback label="Loading Excel import..." />}>
      <InventoryImportPage />
    </Suspense>
  )
}
