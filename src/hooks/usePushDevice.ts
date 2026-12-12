import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import {
  createPushSubscription,
  getPushConfig,
  getPushStatus,
  sendTestPush,
} from '@/api/push.api'
import { websiteOrdersKeys } from '@/hooks/useWebsiteOrders'
import { notificationsKeys } from '@/hooks/useNotifications'
import { getErrorMessage } from '@/lib/errors'
import { isStandaloneDisplay } from '@/lib/pwa/install'
import {
  derivePushUiState,
  hashPushEndpoint,
  isPushSupported,
  isSafeInternalPath,
  readPushDeviceState,
  requiresIosHomeScreenApp,
  setPushDeviceState,
  urlBase64ToUint8Array,
  type PushDeviceUiState,
} from '@/lib/pwa/push'
import { getBrowserPushSubscription, revokePushForSignOut } from '@/lib/pwa/pushSession'
import type { PushConfig, PushSubscriptionStatus } from '@/types/push'

export interface PushDeviceController {
  state: PushDeviceUiState
  isChecking: boolean
  isSupported: boolean
  isIosInstallRequired: boolean
  serverAvailable: boolean
  permission: NotificationPermission | 'unsupported'
  endpointHash: string | null
  status: PushSubscriptionStatus | null
  config: PushConfig | null
  busy: boolean
  message: string | null
  error: string | null
  enabledForDevice: boolean
  enable: () => Promise<void>
  disable: () => Promise<void>
  sendTest: () => Promise<void>
  refresh: () => Promise<void>
}

const currentPermission = (): NotificationPermission | 'unsupported' =>
  typeof Notification === 'undefined' ? 'unsupported' : Notification.permission

const responseStatus = (error: unknown): number | undefined =>
  (error as { response?: { status?: number } } | null)?.response?.status

const responseCode = (error: unknown): string | undefined =>
  (error as { response?: { data?: { code?: string } } } | null)?.response?.data?.code

export function usePushDevice(userId: string | undefined): PushDeviceController {
  const queryClient = useQueryClient()
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(currentPermission)
  const [browserHash, setBrowserHash] = useState<string | null>(null)
  const [hasBrowserSubscription, setHasBrowserSubscription] = useState(false)
  const [busy, setBusy] = useState(false)
  const [serviceWorkerRegistered, setServiceWorkerRegistered] = useState<boolean | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const reconciledKey = useRef<string | null>(null)

  const baseSupport = isPushSupported({
    hasServiceWorker: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
    hasPushManager: typeof window !== 'undefined' && 'PushManager' in window,
    hasNotification: typeof Notification !== 'undefined',
    isSecureContext: typeof window !== 'undefined' && window.isSecureContext,
  })
  const support = baseSupport && serviceWorkerRegistered === true
  const iosInstallRequired =
    typeof navigator !== 'undefined' &&
    requiresIosHomeScreenApp({
      userAgent: navigator.userAgent,
      maxTouchPoints: navigator.maxTouchPoints,
      standalone: isStandaloneDisplay(),
    })

  const configQuery = useQuery({
    queryKey: ['push', 'config', userId ?? 'anonymous'],
    queryFn: getPushConfig,
    enabled: Boolean(userId),
    staleTime: 60_000,
  })
  const statusQuery = useQuery({
    queryKey: ['push', 'status', userId ?? 'anonymous'],
    queryFn: getPushStatus,
    enabled: Boolean(userId),
    staleTime: 15_000,
    refetchOnWindowFocus: true,
  })

  const config = configQuery.data
  const status = statusQuery.data
  const refetchStatus = statusQuery.refetch
  const refetchConfig = configQuery.refetch
  const endpointHashesKey = status?.endpointHashes.join(',') ?? ''

  useEffect(() => {
    if (!baseSupport) {
      setServiceWorkerRegistered(false)
      return
    }
    let active = true
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000))
    void Promise.race([navigator.serviceWorker.ready, timeout])
      .then((registration) => { if (active) setServiceWorkerRegistered(Boolean(registration)) })
      .catch(() => { if (active) setServiceWorkerRegistered(false) })
    // A slow install may finish after the timeout; a later activation still enables the control.
    void navigator.serviceWorker.ready
      .then(() => { if (active) setServiceWorkerRegistered(true) })
      .catch(() => undefined)
    return () => { active = false }
  }, [baseSupport, userId])

  // Permission can be changed in browser/OS settings without an app event.
  useEffect(() => {
    const sync = () => setPermission(currentPermission())
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('focus', sync)
    return () => {
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('focus', sync)
    }
  }, [])

  // In-app freshness when the worker displays a push; no payload data is trusted here.
  useEffect(() => {
    if (!userId || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
    const handleMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; path?: unknown } | null
      if (!data) return
      if (data.type === 'verde-navigate' && typeof data.path === 'string' && isSafeInternalPath(data.path, window.location.origin)) {
        window.location.assign(data.path)
        return
      }
      if (data.type !== 'verde-push-received') return
      void queryClient.invalidateQueries({ queryKey: notificationsKeys.user(userId) })
      void queryClient.invalidateQueries({ queryKey: websiteOrdersKeys.all })
    }
    navigator.serviceWorker.addEventListener('message', handleMessage)
    return () => navigator.serviceWorker.removeEventListener('message', handleMessage)
  }, [queryClient, userId])

  /**
   * Startup (and status refresh) reconciles an existing opt-in only. It never prompts and
   * never claims a subscription that belongs to a previous account; that device is dropped
   * locally so the previous owner's endpoint cannot keep delivering here.
   */
  useEffect(() => {
    if (!userId || !support || !config || !status || configQuery.isError || statusQuery.isError) return

    const key = `${userId}:${permission}:${config.available}:${endpointHashesKey}`
    if (reconciledKey.current === key) return
    reconciledKey.current = key

    let cancelled = false
    void (async () => {
      try {
        const subscription = await getBrowserPushSubscription()
        const hash = subscription ? await hashPushEndpoint(subscription.endpoint) : null
        const owned = Boolean(hash && status.endpointHashes.includes(hash))
        const cached = await readPushDeviceState()

        if (cached && !cached.enabled && cached.userId === userId && cached.endpointHash) {
          const { serverRevoked } = await revokePushForSignOut(userId)
          if (!cancelled) {
            setBrowserHash(serverRevoked ? null : cached.endpointHash)
            setHasBrowserSubscription(false)
            setMessage(serverRevoked ? 'Notifications are off for this device.' : 'Notifications are off locally. Server revocation is still pending; try turning them off again when online.')
          }
          if (serverRevoked) await refetchStatus().catch(() => undefined)
          return
        }

        if (subscription && !owned) {
          if (!config.available) {
            // Do not destroy a device binding while the sender/status is only temporarily unavailable.
            if (!cancelled) {
              setBrowserHash(hash)
              setHasBrowserSubscription(true)
            }
            return
          }

          // The browser rotated or lost its server row, but this account had already opted
          // in on this device: re-register the existing grant without another prompt.
          if (cached?.enabled && cached.userId === userId && permission === 'granted') {
            const json = subscription.toJSON()
            if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
              try {
                await createPushSubscription({
                  endpoint: json.endpoint,
                  keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
                  origin: window.location.origin,
                })
                await setPushDeviceState({ enabled: true, userId, endpointHash: hash as string })
                if (!cancelled) {
                  setBrowserHash(hash)
                  setHasBrowserSubscription(true)
                  setMessage('This device’s notification subscription was refreshed.')
                }
                await refetchStatus().catch(() => undefined)
                return
              } catch {
                if (!cancelled) setActionError('This device’s notification subscription could not be refreshed. Try again from Device notifications.')
                return
              }
            }
          }

          await subscription.unsubscribe().catch(() => undefined)
          await setPushDeviceState({ enabled: false, userId: null, endpointHash: null })
          if (!cancelled) {
            setBrowserHash(null)
            setHasBrowserSubscription(false)
            setMessage('This device was linked to another account. Notifications are off here until you enable them again.')
          }
          return
        }

        if (subscription && hash) {
          const enabled = permission === 'granted'
          await setPushDeviceState({ enabled, userId, endpointHash: hash })
          if (!cancelled) {
            setBrowserHash(hash)
            setHasBrowserSubscription(true)
          }
          return
        }

        if (cached?.enabled) await setPushDeviceState({ enabled: false, userId: null, endpointHash: null })
        if (!cancelled) {
          setBrowserHash(null)
          setHasBrowserSubscription(false)
        }
      } catch {
        if (!cancelled) setActionError('The notification subscription could not be checked on this device.')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [config, configQuery.isError, endpointHashesKey, permission, refetchStatus, status, statusQuery.isError, support, userId])

  const serverAvailable = config?.available ?? false
  const ownedByCurrentUser = Boolean(browserHash && status?.endpointHashes.includes(browserHash))
  const isChecking = Boolean(userId) && (serviceWorkerRegistered === null || (support && (configQuery.isPending || statusQuery.isPending)))
  const state = derivePushUiState({
    supported: support,
    iosInstallRequired,
    serverUnavailable: configQuery.isSuccess && !serverAvailable,
    permission,
    browserSubscription: hasBrowserSubscription,
    ownedByCurrentUser,
    keyMismatch: Boolean(browserHash && status?.keyMismatchEndpointHashes?.includes(browserHash)),
    error: Boolean(actionError || configQuery.isError || statusQuery.isError),
  })
  const enabledForDevice = !isChecking && state === 'subscribed'

  const enable = useCallback(async () => {
    if (!userId || busy) return
    setActionError(null)
    setMessage(null)

    if (!config?.available || !config.publicKey) {
      setActionError('Notifications are not configured on this server. The in-app inbox still works.')
      return
    }
    if (permission === 'denied') {
      setActionError('Notifications are blocked for this site. Allow them in your browser or device settings, then try again.')
      return
    }

    // Must be the first async step: iOS only shows the prompt from the user's gesture.
    const permissionResult = Notification.permission === 'default' ? Notification.requestPermission() : Promise.resolve(Notification.permission)
    setBusy(true)
    let subscription: PushSubscription | null = null
    let createdSubscription = false

    try {
      const result = await permissionResult
      setPermission(result)
      if (result !== 'granted') {
        setActionError('Notifications were not allowed. You can enable them later in browser settings.')
        return
      }

      const registration = await navigator.serviceWorker.getRegistration()
      if (!registration) throw new Error('Notifications are not ready in this browser. Reload Verde and try again.')
      await navigator.serviceWorker.ready
      subscription = await registration.pushManager.getSubscription()
      if (subscription) {
        const existingHash = await hashPushEndpoint(subscription.endpoint)
        if (!status?.endpointHashes.includes(existingHash)) {
          await subscription.unsubscribe().catch(() => undefined)
          subscription = null
        }
      }

      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(config.publicKey),
        })
        createdSubscription = true
      }

      const json = subscription.toJSON()
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error('The browser did not finish the notification subscription. Try again.')
      }

      await createPushSubscription({
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        origin: window.location.origin,
      })

      const hash = await hashPushEndpoint(subscription.endpoint)
      await setPushDeviceState({ enabled: true, userId, endpointHash: hash })
      setBrowserHash(hash)
      setHasBrowserSubscription(true)
      await refetchStatus().catch(() => undefined)
      setMessage('Notifications are on for this device.')
    } catch (error) {
      // A subscription that never reached the server must not look enabled.
      if (createdSubscription && subscription) await subscription.unsubscribe().catch(() => undefined)
      if (createdSubscription) await setPushDeviceState({ enabled: false, userId: null, endpointHash: null })
      setActionError(getErrorMessage(error, { context: 'update', fallback: 'Notifications could not be enabled on this device.' }))
    } finally {
      setBusy(false)
    }
  }, [busy, config, permission, refetchStatus, status, userId])

  const disable = useCallback(async () => {
    if (!userId || busy) return
    setBusy(true)
    setActionError(null)
    setMessage(null)

    try {
      const { serverRevoked } = await revokePushForSignOut(userId)
      const pending = await readPushDeviceState()
      setBrowserHash(pending?.endpointHash ?? null)
      setHasBrowserSubscription(false)
      await refetchStatus().catch(() => undefined)
      setMessage(
        serverRevoked
          ? 'Notifications are off for this device.'
          : 'Notifications are off on this device. The server could not be reached, so alerts may keep arriving until the old link is revoked.',
      )
    } catch (error) {
      setActionError(getErrorMessage(error, { context: 'update', fallback: 'Notifications could not be disabled on this device.' }))
    } finally {
      setBusy(false)
    }
  }, [busy, refetchStatus, userId])

  const sendTest = useCallback(async () => {
    if (!userId || busy || !browserHash) return
    setBusy(true)
    setActionError(null)
    setMessage(null)

    try {
      await sendTestPush(browserHash)
      setMessage('Test requested. It appears only if your browser and OS allow it.')
    } catch (error) {
      if (responseCode(error) === 'PUSH_KEY_CHANGED') {
        await refetchStatus().catch(() => undefined)
        setActionError('The notification key changed. Turn notifications off and on again on this device.')
      } else if (responseCode(error) === 'PUSH_SUBSCRIPTION_GONE' || responseStatus(error) === 404) {
        const subscription = await getBrowserPushSubscription()
        if (subscription) await subscription.unsubscribe().catch(() => undefined)
        await setPushDeviceState({ enabled: false, userId: null, endpointHash: null })
        setBrowserHash(null)
        setHasBrowserSubscription(false)
        await refetchStatus().catch(() => undefined)
        setActionError('This device subscription has expired. Enable notifications again.')
      } else {
        setActionError(getErrorMessage(error, { context: 'update', fallback: 'The test notification could not be sent.' }))
      }
    } finally {
      setBusy(false)
    }
  }, [browserHash, busy, refetchStatus, userId])

  const refresh = useCallback(async () => {
    setActionError(null)
    reconciledKey.current = null
    await Promise.all([refetchConfig(), refetchStatus()])
  }, [refetchConfig, refetchStatus])

  return {
    state,
    isChecking,
    isSupported: support,
    isIosInstallRequired: iosInstallRequired,
    serverAvailable,
    permission,
    endpointHash: browserHash,
    status: status ?? null,
    config: config ?? null,
    busy,
    message,
    error: actionError ?? (configQuery.isError || statusQuery.isError ? getErrorMessage(configQuery.error ?? statusQuery.error, { context: 'load' }) : null),
    enabledForDevice,
    enable,
    disable,
    sendTest,
    refresh,
  }
}
