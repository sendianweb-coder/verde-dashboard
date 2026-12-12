import {
  AlertCircle,
  BellOff,
  BellRing,
  CheckCircle2,
  Info,
  KeyRound,
  Loader2,
  MonitorX,
  ServerOff,
  Share,
  ShieldAlert,
  type LucideIcon,
} from 'lucide-react'

import { usePushDeviceContext } from '@/components/notifications/pushDeviceContext'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { DEVICE_NOTIFICATION_TONE_STYLES, DEVICE_NOTIFICATION_VIEWS } from '@/lib/notificationUi'
import type { PushDeviceUiState } from '@/lib/pwa/push'

const stateIcons: Record<PushDeviceUiState, LucideIcon> = {
  unsupported: MonitorX,
  'ios-install-required': Share,
  'server-unavailable': ServerOff,
  'permission-default': BellOff,
  'permission-denied': ShieldAlert,
  'permission-granted-unsubscribed': BellRing,
  'key-changed': KeyRound,
  subscribed: CheckCircle2,
  error: AlertCircle,
}

interface DeviceNotificationSettingsProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCloseAutoFocus: (event: Event) => void
}

export function DeviceNotificationSettings({ open, onOpenChange, onCloseAutoFocus }: DeviceNotificationSettingsProps) {
  const push = usePushDeviceContext()
  const view = DEVICE_NOTIFICATION_VIEWS[push.state]
  const tone = DEVICE_NOTIFICATION_TONE_STYLES[view.tone]
  const StatusIcon = stateIcons[push.state]
  const canEnable = push.state === 'permission-default' || push.state === 'permission-granted-unsubscribed'
  const canDisable = push.state === 'subscribed' || Boolean(push.endpointHash)
  const canTest = push.state === 'subscribed'
  const canRecheck = push.state === 'permission-denied' || push.state === 'server-unavailable' || push.state === 'error'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] gap-3 overflow-y-auto overscroll-contain p-5 sm:max-w-[25rem]"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogHeader className="space-y-1 pr-8 text-left">
          <DialogTitle className="text-base">Device notifications</DialogTitle>
          <DialogDescription className="text-sm leading-relaxed text-text-secondary">
            Choose whether this browser shows alerts for new orders and request updates.
          </DialogDescription>
        </DialogHeader>

        {push.isChecking ? (
          <p role="status" className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2.5 text-body-sm text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            Checking this device…
          </p>
        ) : (
          <div className="space-y-3">
            <div role="status" aria-busy={push.busy} className={cn('flex items-start gap-3 rounded-xl border px-3 py-2.5', tone.row)}>
              <span aria-hidden="true" className={cn('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', tone.icon)}>
                {push.busy ? (
                  <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <StatusIcon className="h-4 w-4" />
                )}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium leading-5 [overflow-wrap:anywhere]">{view.label}</p>
                <p className="mt-0.5 text-body-sm [overflow-wrap:anywhere]">{view.detail}</p>
              </div>
            </div>

            {push.message ? (
              <p role="status" className="flex items-start gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-body-sm text-text-primary [overflow-wrap:anywhere]">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-text-secondary" aria-hidden="true" />
                {push.message}
              </p>
            ) : null}

            {push.error ? (
              <p role="alert" className="flex items-start gap-2 rounded-lg border border-rejected-bg bg-rejected-bg/40 px-3 py-2 text-body-sm text-rejected-text [overflow-wrap:anywhere]">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {push.error}
              </p>
            ) : null}

            {view.steps ? (
              <ol className="list-decimal space-y-1 pl-5 text-body-sm text-text-secondary marker:text-text-muted">
                {view.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            ) : null}

            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <div className="flex flex-wrap items-center gap-2">
                {canTest ? (
                  <Button type="button" variant="secondary" size="sm" onClick={() => void push.sendTest()} disabled={push.busy} aria-busy={push.busy}>
                    Send test
                  </Button>
                ) : null}
                {canDisable ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => void push.disable()} disabled={push.busy} aria-busy={push.busy}>
                    Turn off
                  </Button>
                ) : null}
              </div>

              <div className="ml-auto flex flex-wrap items-center gap-2">
                {canRecheck ? (
                  <Button type="button" variant="secondary" size="sm" onClick={() => void push.refresh()} disabled={push.busy}>
                    {push.state === 'permission-denied' ? 'Check again' : 'Try again'}
                  </Button>
                ) : null}
                {canEnable ? (
                  <Button
                    type="button"
                    size="sm"
                    className="bg-[#1b61c9] shadow-none hover:bg-[#254fad] focus-visible:ring-[#1b61c9]"
                    onClick={() => void push.enable()}
                    disabled={push.busy}
                    aria-busy={push.busy}
                  >
                    Enable notifications
                  </Button>
                ) : null}
                <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        )}

        <p className="text-xs leading-relaxed text-text-secondary">
          Focus, battery, and network settings can delay alerts. Applies only to this device.
        </p>

        <details className="rounded-lg border border-border bg-surface px-3 py-2 text-body-sm text-text-secondary">
          <summary className="cursor-pointer rounded-md text-text-primary marker:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2">
            How alerts work
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Alert text stays generic: no customer, contact, money, or payroll detail.</li>
            <li>Opening an alert follows your normal sign-in and role access.</li>
            <li>Test sends are limited to 3 every 10 minutes.</li>
          </ul>
        </details>
      </DialogContent>
    </Dialog>
  )
}
