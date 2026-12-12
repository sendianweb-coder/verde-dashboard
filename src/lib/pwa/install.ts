/**
 * Installability helpers. Installation is independent of notifications: nothing here asks
 * for permission or subscribes the device to push.
 */
export type InstallState = 'installed' | 'prompt' | 'ios-manual' | 'manual'

export interface InstallHint {
  standalone: boolean
  promptAvailable: boolean
  userAgent: string
  maxTouchPoints: number
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
let captureStarted = false

/** iPadOS 13+ reports a desktop macOS user agent, so the touch screen has to identify it. */
export function detectIos(userAgent: string, maxTouchPoints: number): boolean {
  if (/iphone|ipod|ipad/i.test(userAgent)) {
    return true
  }
  return /macintosh/i.test(userAgent) && maxTouchPoints > 1
}

export function getInstallState(hint: InstallHint): InstallState {
  if (hint.standalone) {
    return 'installed'
  }
  if (hint.promptAvailable) {
    return 'prompt'
  }
  return detectIos(hint.userAgent, hint.maxTouchPoints) ? 'ios-manual' : 'manual'
}

export function getInstallSteps(state: InstallState): string[] {
  switch (state) {
    case 'ios-manual':
      return [
        'Open Verde in Safari.',
        'Tap the Share button in the toolbar.',
        'Choose Add to Home Screen, then tap Add.',
        'Open Verde from your Home Screen.',
      ]
    case 'manual':
      return ['Open your browser menu.', 'Choose Install app, Install, or Add to Home screen.', 'Open Verde from your app list.']
    default:
      return []
  }
}

export function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') {
    return false
  }
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  return window.matchMedia('(display-mode: standalone)').matches || iosStandalone
}

export function getInstallHint(): InstallHint {
  return {
    standalone: isStandaloneDisplay(),
    promptAvailable: deferredPrompt !== null,
    userAgent: window.navigator.userAgent,
    maxTouchPoints: window.navigator.maxTouchPoints,
  }
}

/** Chromium fires this early, so it has to be captured before any UI mounts. */
export function initInstallPromptCapture(): void {
  if (captureStarted) {
    return
  }
  captureStarted = true
  window.addEventListener(
    'beforeinstallprompt',
    ((event: BeforeInstallPromptEvent) => {
      event.preventDefault()
      deferredPrompt = event
    }) as EventListener,
  )
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
  })
}

export type InstallPromptResult = 'unavailable' | 'accepted' | 'dismissed'

export async function promptInstall(): Promise<InstallPromptResult> {
  const event = deferredPrompt
  if (!event) {
    return 'unavailable'
  }
  // A captured prompt event can only be used once.
  deferredPrompt = null
  await event.prompt()
  const choice = await event.userChoice
  return choice.outcome === 'accepted' ? 'accepted' : 'dismissed'
}
