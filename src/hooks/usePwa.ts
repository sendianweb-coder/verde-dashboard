import { useEffect, useState } from 'react'

import { getInstallHint, getInstallState, promptInstall, type InstallState } from '@/lib/pwa/install'
import { onUpdateAvailable } from '@/lib/pwa/serviceWorker'

export function useServiceWorkerUpdate(): (() => void) | null {
  const [applyUpdate, setApplyUpdate] = useState<(() => void) | null>(null)

  useEffect(() => onUpdateAvailable((apply) => setApplyUpdate(() => apply)), [])

  return applyUpdate
}

export function useInstallState(): { state: InstallState; requestInstall: () => Promise<void> } {
  const [state, setState] = useState<InstallState>(() => getInstallState(getInstallHint()))

  useEffect(() => {
    const sync = () => setState(getInstallState(getInstallHint()))
    const standalone = window.matchMedia('(display-mode: standalone)')
    window.addEventListener('appinstalled', sync)
    window.addEventListener('beforeinstallprompt', sync)
    standalone.addEventListener('change', sync)
    return () => {
      window.removeEventListener('appinstalled', sync)
      window.removeEventListener('beforeinstallprompt', sync)
      standalone.removeEventListener('change', sync)
    }
  }, [])

  const requestInstall = async () => {
    setState(getInstallState(getInstallHint()))
    await promptInstall()
    setState(getInstallState(getInstallHint()))
  }

  return { state, requestInstall }
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(() => navigator.onLine)

  useEffect(() => {
    const sync = () => setIsOnline(navigator.onLine)
    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    return () => {
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
    }
  }, [])

  return isOnline
}
