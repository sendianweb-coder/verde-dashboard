import { useOnlineStatus } from '@/hooks/usePwa'

export function OfflineNotice() {
  const isOnline = useOnlineStatus()

  if (isOnline) {
    return null
  }

  return (
    <p role="status" className="border-b border-warning/40 bg-pending-bg px-4 py-2 text-sm text-text-primary lg:px-6">
      You are offline. Changes cannot be saved until the connection returns.
    </p>
  )
}
