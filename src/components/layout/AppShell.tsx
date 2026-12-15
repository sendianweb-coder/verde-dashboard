import { useEffect, useState } from 'react'
import { Outlet } from 'react-router-dom'

import { PushDeviceProvider } from '@/components/notifications/PushDeviceProvider'
import { PageScrollRestoration } from '@/components/layout/PageScrollRestoration'
import { usePushDeviceContext } from '@/components/notifications/pushDeviceContext'
import { OfflineNotice } from '@/components/pwa/OfflineNotice'
import { UpdateAvailableBar } from '@/components/pwa/UpdateAvailableBar'
import { FrontendErrorListeners } from '@/components/shared/FrontendErrorListeners'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { useSSE } from '@/hooks/useSSE'
import { useRuntimeSettings } from '@/hooks/useSettings'
import { setRuntimePreferences } from '@/lib/runtimePreferences'
import { hasAdminPowers } from '@/lib/roles'
import { useAuthStore } from '@/store/authStore'

import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'

export function AppShell() {
  const userId = useAuthStore((state) => state.user?.id)

  return (
    <PushDeviceProvider userId={userId}>
      <AppShellBody />
    </PushDeviceProvider>
  )
}

function AppShellBody() {
  const role = useAuthStore((state) => state.user?.role)
  const userId = useAuthStore((state) => state.user?.id)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const runtime = useRuntimeSettings()
  const sseEnabled = runtime.data?.general.liveUpdates === true
  const { enabledForDevice } = usePushDeviceContext()
  useEffect(() => {
    setRuntimePreferences(runtime.data)
    return () => setRuntimePreferences(undefined)
  }, [runtime.data])

  // SSE still refreshes caches; a subscribed device gets the OS alert instead of a duplicate toast.
  useSSE(sseEnabled && (hasAdminPowers(role) || role === 'STORE_KEEPER' || role === 'EMPLOYEE'), userId, role, enabledForDevice)

  return (
    <div className="min-h-screen bg-page lg:flex">
      <FrontendErrorListeners />
      <Sidebar />

      <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <SheetContent side="left" className="w-[18rem] p-0 sm:max-w-[18rem] lg:hidden">
          <SheetTitle className="sr-only">Navigation menu</SheetTitle>
          <Sidebar mobile onNavigate={() => setMobileNavOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <Topbar onOpenMobileNav={() => setMobileNavOpen(true)} />
        <OfflineNotice />
        <UpdateAvailableBar />
        <main className="min-w-0 flex-1 bg-page p-4 lg:p-6">
          <PageScrollRestoration />
          {runtime.isError ? <p role="status" className="mb-4 rounded-lg border border-warning bg-pending-bg p-3 text-sm">App preferences could not be refreshed. Previously loaded preferences remain in use; new sessions use safe disabled defaults until they load.</p> : null}
          <Outlet />
        </main>
      </div>
    </div>
  )
}
