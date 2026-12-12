/**
 * Presentation data for the realtime event toast and the device-notification dialog.
 * Kept free of React so `notificationUi.test.mjs` can cover every device state.
 */
import type { ExternalToast } from 'sonner'

import type { PushDeviceUiState } from './pwa/push.ts'
import type { NotificationToastAction } from './realtimeNotifications.ts'

export type NotificationTone = 'positive' | 'info' | 'warning' | 'critical' | 'neutral'

export interface DeviceNotificationView {
  /** Short status label that carries the state on its own. */
  label: string
  /** The one thing the user needs to do or know right now. */
  detail: string
  tone: NotificationTone
  /** Ordered recovery steps, used by the iOS install state only. */
  steps?: readonly string[]
}

export const DEVICE_NOTIFICATION_VIEWS: Record<PushDeviceUiState, DeviceNotificationView> = {
  unsupported: {
    label: 'Not available in this browser',
    detail: 'Use a supported browser, or install Verde and open it from the Home Screen or dock. The in-app inbox still works.',
    tone: 'neutral',
  },
  'ios-install-required': {
    label: 'Add Verde to your Home Screen',
    detail: 'On iPhone and iPad, alerts only work inside the installed app.',
    tone: 'info',
    steps: [
      'Open Verde in Safari.',
      'Tap Share, then Add to Home Screen.',
      'Open Verde from the Home Screen icon.',
      'Return here and choose Enable notifications.',
    ],
  },
  'server-unavailable': {
    label: 'Not set up on this server',
    detail: 'No notification sender is configured. New alerts still reach the in-app inbox.',
    tone: 'neutral',
  },
  'permission-default': {
    label: 'Off on this device',
    detail: 'Turn on alerts for new website orders and request updates while Verde is closed.',
    tone: 'neutral',
  },
  'permission-denied': {
    label: 'Blocked by the browser',
    detail: 'Allow notifications for Verde in your browser or device settings, then choose Check again.',
    tone: 'critical',
  },
  'permission-granted-unsubscribed': {
    label: 'Allowed, but not saved',
    detail: 'This device is not linked to your account yet. Choose Enable notifications to finish setup.',
    tone: 'warning',
  },
  'key-changed': {
    label: 'Needs setting up again',
    detail: 'The server’s notification key changed. Turn notifications off, then on again.',
    tone: 'warning',
  },
  subscribed: {
    label: 'On for this device',
    detail: 'Alerts can arrive while Verde is closed. Opening one uses your normal sign-in.',
    tone: 'positive',
  },
  error: {
    label: 'Needs attention',
    detail: 'Review the message below, then try again. The in-app inbox still works.',
    tone: 'critical',
  },
}

/** Status states reuse the existing badge tints so colour keeps one meaning across the app. */
export const DEVICE_NOTIFICATION_TONE_STYLES: Record<NotificationTone, { row: string; icon: string }> = {
  positive: { row: 'border-brand-100 bg-brand-50 text-brand-700', icon: 'bg-brand-100 text-brand-700' },
  info: { row: 'border-approved-bg bg-approved-bg/45 text-approved-text', icon: 'bg-approved-bg text-approved-text' },
  warning: { row: 'border-pending-bg bg-pending-bg/50 text-pending-text', icon: 'bg-pending-bg text-pending-text' },
  critical: { row: 'border-rejected-bg bg-rejected-bg/45 text-rejected-text', icon: 'bg-rejected-bg text-rejected-text' },
  neutral: { row: 'border-border bg-surface text-text-primary', icon: 'bg-stat-icon-bg text-stat-icon' },
}

/** Shared class that scopes the realtime toast skin in `RealtimeToast.css`. */
export const REALTIME_TOAST_CLASS = 'verde-realtime-toast'

/** Keep an actionable notification available until the user opens or dismisses it. */
export const REALTIME_TOAST_DURATION_MS = { withAction: Infinity, withoutAction: 5000 } as const

export function realtimeToastDuration(hasAction: boolean): number {
  return hasAction ? REALTIME_TOAST_DURATION_MS.withAction : REALTIME_TOAST_DURATION_MS.withoutAction
}

/** Sonner options for one realtime event; the caller adds the event icon. */
export function realtimeToastOptions(action?: NotificationToastAction): ExternalToast {
  return {
    className: REALTIME_TOAST_CLASS,
    closeButton: true,
    duration: realtimeToastDuration(Boolean(action)),
    action: action ? { label: action.label, onClick: action.onClick } : undefined,
  }
}
