import { useRef, useState } from 'react'
import { Bell } from 'lucide-react'

import { DeviceNotificationSettings } from '@/components/notifications/DeviceNotificationSettings'
import { NotificationDrawer } from '@/components/notifications/NotificationDrawer'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useNotifications } from '@/hooks/useNotifications'
import { unreadBadgeLabel } from '@/lib/notifications'
import { useAuthStore } from '@/store/authStore'

export function NotificationBell() {
  const userId = useAuthStore((state) => state.user?.id)
  const inbox = useNotifications(userId)
  const badge = unreadBadgeLabel(inbox.data?.unreadCount ?? 0)
  const [isDeviceSettingsOpen, setIsDeviceSettingsOpen] = useState(false)
  const bell = useRef<HTMLButtonElement>(null)

  return (
    <>
      <Popover>
        <PopoverTrigger asChild>
          <button
            ref={bell}
            type="button"
            className="relative rounded-full p-2 text-text-secondary hover:bg-surface hover:text-text-primary"
            aria-label={badge ? `Open notifications, ${badge} unread` : 'Open notifications'}
          >
            <Bell className="h-5 w-5" />
            {badge ? (
              <span className="absolute -right-0.5 -top-0.5 rounded-full bg-error px-1.5 py-0.5 text-[10px] font-semibold text-text-inverse">
                {badge}
              </span>
            ) : null}
          </button>
        </PopoverTrigger>

        <PopoverContent align="end" className="w-96 max-w-[calc(100vw-2rem)] border-border bg-surface-raised p-0">
          <NotificationDrawer onOpenDeviceSettings={() => setIsDeviceSettingsOpen(true)} />
        </PopoverContent>
      </Popover>

      <DeviceNotificationSettings
        open={isDeviceSettingsOpen}
        onOpenChange={setIsDeviceSettingsOpen}
        onCloseAutoFocus={(event) => { event.preventDefault(); bell.current?.focus() }}
      />
    </>
  )
}
