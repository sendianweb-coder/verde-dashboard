import { STATUS_COLORS } from '@/lib/constants'
import { cn } from '@/lib/utils'
import { websiteOrderStatusLabel } from '@/lib/websiteOrders'

export function WebsiteOrderStatusBadge({ status }: { status: string }) {
  const colors = STATUS_COLORS[status === 'on-hold' ? 'PENDING' : status.toUpperCase()]
  return (
    <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium', colors?.bg ?? 'bg-background', colors?.text ?? 'text-text-secondary')}>
      {websiteOrderStatusLabel(status)}
    </span>
  )
}
