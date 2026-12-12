/**
 * Service worker registration and update prompting.
 *
 * The worker never activates on its own (see public/sw.js), so an open form is never
 * reloaded behind the user's back. This module only reports that an update is waiting and
 * gives the UI a function that the user has to call.
 */
export const SERVICE_WORKER_URL = '/sw.js'
export const SKIP_WAITING = 'SKIP_WAITING'

export interface ServiceWorkerContext {
  isProduction: boolean
  protocol: string
  hostname: string
  hasServiceWorker: boolean
}

export function shouldRegisterServiceWorker(context: ServiceWorkerContext): boolean {
  if (!context.hasServiceWorker) {
    return false
  }
  // The dev server rebuilds on every edit; a worker there would hide changes and is not
  // the build that ships.
  if (!context.isProduction) {
    return false
  }
  return context.protocol === 'https:' || context.hostname === 'localhost' || context.hostname === '127.0.0.1'
}

type UpdateListener = (applyUpdate: () => void) => void

const updateListeners = new Set<UpdateListener>()
let pendingUpdate: (() => void) | null = null

export function onUpdateAvailable(listener: UpdateListener): () => void {
  updateListeners.add(listener)
  if (pendingUpdate) {
    listener(pendingUpdate)
  }
  return () => {
    updateListeners.delete(listener)
  }
}

/**
 * Phase 3 hook: `navigator.serviceWorker.ready` resolves with the registration created
 * here, so push can call `registration.pushManager.subscribe()` without touching this file.
 */
export function initServiceWorker(): void {
  if (
    !shouldRegisterServiceWorker({
      isProduction: import.meta.env.PROD,
      protocol: window.location.protocol,
      hostname: window.location.hostname,
      hasServiceWorker: 'serviceWorker' in navigator,
    })
  ) {
    return
  }

  const container = navigator.serviceWorker

  void container
    .register(SERVICE_WORKER_URL, { scope: '/', updateViaCache: 'none' })
    .then((registration) => {
      const offerUpdate = (worker: ServiceWorker) => {
        const applyUpdate = () => {
          // Reload only once the new worker controls the page, and only after this click.
          container.addEventListener('controllerchange', () => window.location.reload(), { once: true })
          worker.postMessage({ type: SKIP_WAITING })
        }
        pendingUpdate = applyUpdate
        updateListeners.forEach((listener) => listener(applyUpdate))
      }

      // A worker that finished installing on an earlier visit.
      if (registration.waiting && container.controller) {
        offerUpdate(registration.waiting)
      }

      registration.addEventListener('updatefound', () => {
        const installing = registration.installing
        if (!installing) {
          return
        }
        installing.addEventListener('statechange', () => {
          // Without a controller this is the first install, not an update to apply.
          if (installing.state === 'installed' && container.controller) {
            offerUpdate(installing)
          }
        })
      })

      // ERP tabs stay open for days, so re-check for a deployment when the tab returns.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          void registration.update().catch(() => undefined)
        }
      })
    })
    .catch(() => {
      // A blocked or unsupported worker must not stop the app from running.
    })
}
