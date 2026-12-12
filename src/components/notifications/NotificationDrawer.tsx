import { BellRing } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { EVENT_ICON } from '@/lib/constants'
import { getErrorMessage } from '@/lib/errors'
import { notificationRoute } from '@/lib/notifications'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  NOTIFICATION_PAGE_SIZE,
  useClearNotifications,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from '@/hooks/useNotifications'
import { useAuthStore } from '@/store/authStore'

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

interface NotificationDrawerProps {
  onOpenDeviceSettings: () => void
}

export function NotificationDrawer({ onOpenDeviceSettings }: NotificationDrawerProps) {
  const navigate = useNavigate()
  const userId = useAuthStore((state) => state.user?.id)
  const role = useAuthStore((state) => state.user?.role)
  const inbox = useNotifications(userId)
  const markRead = useMarkNotificationRead()
  const markAllRead = useMarkAllNotificationsRead()
  const clear = useClearNotifications()

  const notifications = inbox.data?.notifications ?? []
  const unreadCount = inbox.data?.unreadCount ?? 0
  const total = inbox.data?.total ?? 0

  const runAction = async (action: { mutateAsync: () => Promise<unknown> }, failureMessage: string) => {
    try {
      await action.mutateAsync()
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'update', fallback: failureMessage }))
    }
  }

  return (
    <div className="w-full space-y-3 rounded-lg border border-border bg-surface-raised p-3 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-text-primary">
          Notifications
          {unreadCount > 0 ? <span className="ml-2 text-xs font-normal text-text-muted">{unreadCount} unread</span> : null}
        </p>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => void runAction(markAllRead, 'Notifications could not be marked read. Please try again.')}
            disabled={unreadCount === 0 || markAllRead.isPending}
          >
            Mark all read
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => void runAction(clear, 'Notifications could not be cleared. Please try again.')}
            disabled={notifications.length === 0 || clear.isPending}
          >
            Clear
          </Button>
        </div>
      </div>

      <div className="max-h-80 space-y-2 overflow-y-auto" aria-live="polite" aria-busy={inbox.isFetching}>
        {inbox.isPending ? (
          <p role="status" className="text-sm text-text-secondary">Loading notifications…</p>
        ) : inbox.isError ? (
          <div role="alert" className="space-y-2 rounded-md border border-warning bg-pending-bg p-2">
            <p className="text-sm text-pending-text">{getErrorMessage(inbox.error, { context: 'load' })}</p>
            <Button type="button" variant="secondary" size="sm" onClick={() => void inbox.refetch()}>
              Try again
            </Button>
          </div>
        ) : notifications.length === 0 ? (
          <p className="text-sm text-text-secondary">No notifications yet.</p>
        ) : (
          notifications.map((notification) => {
            const Icon = EVENT_ICON[notification.type] ?? EVENT_ICON['request-status-changed']
            const link = notificationRoute(role, notification)
            const markAsRead = () => {
              if (!notification.read && !markRead.isPending) markRead.mutate(notification.id)
            }
            const label = `${notification.read ? '' : 'Unread: '}${notification.message}`

            return (
              <article key={notification.id} className={cn('rounded-md border border-border p-2', !notification.read && 'bg-surface')}>
                <div className="flex items-start gap-2 text-sm text-text-primary">
                  <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', notification.read ? 'text-text-muted' : 'text-brand-600')} aria-hidden="true" />
                  {link ? (
                    <button
                      type="button"
                      className="text-left underline decoration-transparent underline-offset-2 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
                      aria-label={label}
                      onClick={() => {
                        markAsRead()
                        navigate(link)
                      }}
                    >
                      {notification.message}
                    </button>
                  ) : (
                    <span aria-label={label} className={notification.read ? 'text-text-secondary' : undefined}>
                      {notification.message}
                    </span>
                  )}
                  {notification.read ? null : (
                    <span className="ml-auto mt-1 h-2 w-2 shrink-0 rounded-full bg-brand-600" aria-hidden="true" />
                  )}
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <time className="block text-xs text-text-muted" dateTime={notification.createdAt}>
                    {timeFormat.format(new Date(notification.createdAt))}
                  </time>
                  {notification.read ? null : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-[11px]"
                      onClick={markAsRead}
                      disabled={markRead.isPending}
                      aria-label={`Mark read: ${notification.message}`}
                    >
                      Mark read
                    </Button>
                  )}
                </div>
              </article>
            )
          })
        )}
      </div>

      {total > NOTIFICATION_PAGE_SIZE ? (
        <p className="text-xs text-text-muted">Showing the latest {NOTIFICATION_PAGE_SIZE} of {total}.</p>
      ) : null}

      <div className="border-t border-border pt-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 w-full justify-start px-2 text-xs"
          onClick={onOpenDeviceSettings}
        >
          <BellRing className="mr-2 h-4 w-4" aria-hidden="true" />
          Device notifications
        </Button>
      </div>

    </div>
  )
}
