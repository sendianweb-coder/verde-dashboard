import { disablePushSubscription } from '@/api/push.api'
import { hashPushEndpoint, readPushDeviceState, setPushDeviceState, shouldUnsubscribeForAccountSwitch } from '@/lib/pwa/push'

export async function getBrowserPushSubscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator)) return null
  const registration = await navigator.serviceWorker.getRegistration()
  return registration ? registration.pushManager.getSubscription() : null
}

/**
 * Explicit sign-out/disable unlinks this browser server-side before the session cookie is
 * cleared, then removes the browser subscription. If the API is unreachable the local
 * endpoint is still discarded; the push service will reject the old endpoint later.
 */
export async function revokePushForSignOut(userId: string | null = null): Promise<{ serverRevoked: boolean }> {
  const state = await readPushDeviceState()
  const subscription = await getBrowserPushSubscription().catch(() => null)
  const endpointHash = subscription ? await hashPushEndpoint(subscription.endpoint) : state?.endpointHash ?? null
  const ownerId = userId ?? state?.userId ?? null
  // Save the local off choice before network I/O, retaining a handle if revocation fails.
  await setPushDeviceState({ enabled: false, userId: ownerId, endpointHash })
  let serverRevoked = true

  if (subscription) {
    try {
      await disablePushSubscription({ endpoint: subscription.endpoint })
    } catch (error) {
      serverRevoked = (error as { response?: { status?: number } })?.response?.status === 404
    }
    await subscription.unsubscribe().catch(() => undefined)
  } else {
    if (endpointHash) {
      try {
        await disablePushSubscription({ endpointHash })
      } catch (error) {
        serverRevoked = (error as { response?: { status?: number } })?.response?.status === 404
      }
    }
  }

  if (serverRevoked) await setPushDeviceState({ enabled: false, userId: null, endpointHash: null })
  return { serverRevoked }
}

/** A different account must not inherit this device's previous notification binding. */
export async function reconcilePushAccountForLogin(userId: string): Promise<void> {
  const state = await readPushDeviceState()
  if (!shouldUnsubscribeForAccountSwitch(state, userId)) return

  const subscription = await getBrowserPushSubscription().catch(() => null)
  if (subscription) {
    await subscription.unsubscribe().catch(() => undefined)
  }
  await setPushDeviceState({ enabled: false, userId: null, endpointHash: null })
}

