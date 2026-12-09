import { useEffect, useState } from 'react'
import { Outlet } from 'react-router-dom'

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
  const role = useAuthStore((state) => state.user?.role)
  const userId = useAuthStore((state) => state.user?.id)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const runtime = useRuntimeSettings()
  const sseEnabled = runtime.data?.general.liveUpdates === true
  useEffect(() => {
    setRuntimePreferences(runtime.data)
    return () => setRuntimePreferences(undefined)
  }, [runtime.data])

  useSSE(sseEnabled && (hasAdminPowers(role) || role === 'STORE_KEEPER' || role === 'EMPLOYEE'), userId, role)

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
        <main className="min-w-0 flex-1 bg-page p-4 lg:p-6">
          {runtime.isError ? <p role="status" className="mb-4 rounded-lg border border-warning bg-pending-bg p-3 text-sm">App preferences could not be refreshed. Previously loaded preferences remain in use; new sessions use safe disabled defaults until they load.</p> : null}
          <Outlet />
        </main>
      </div>
    </div>
  )
}
