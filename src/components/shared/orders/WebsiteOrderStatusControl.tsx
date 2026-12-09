import { useRef, useState } from 'react'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useUpdateWebsiteOrderStatus } from '@/hooks/useWebsiteOrders'
import { getErrorMessage } from '@/lib/errors'
import { fulfillmentStatuses, websiteOrderStatusLabel } from '@/lib/websiteOrders'
import type { WebsiteOrderStatus, WebsiteOrderSummary } from '@/types/websiteOrder'

export function WebsiteOrderStatusControl({ order }: { order: WebsiteOrderSummary }) {
  const [selected, setSelected] = useState(order.status)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const update = useUpdateWebsiteOrderStatus()
  const updateButton = useRef<HTMLButtonElement>(null)
  const isSupportedStatus = fulfillmentStatuses.some((option) => option.value === selected)
  const save = async () => {
    if (!isSupportedStatus || update.isPending) return
    setError(null)
    try {
      const result = await update.mutateAsync({ id: order.id, status: selected as WebsiteOrderStatus })
      if (result.status === selected) toast.success(`Order updated to ${websiteOrderStatusLabel(result.status)}`)
      else toast.warning(`Website status is now ${websiteOrderStatusLabel(result.status)}. Review the latest order before changing it again.`)
    } catch (cause) {
      const message = getErrorMessage(cause, { context: 'update' })
      setError(message)
      toast.error(message)
      throw cause
    }
  }
  return (
    <div className="space-y-3">
      <label htmlFor="website-order-status" className="text-sm font-medium text-text-primary">Update fulfillment status</label>
      <div className="flex flex-wrap gap-2">
        <Select value={selected} onValueChange={setSelected} disabled={update.isPending}>
          <SelectTrigger id="website-order-status" className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            {!fulfillmentStatuses.some((option) => option.value === order.status) ? <SelectItem value={order.status} disabled>{websiteOrderStatusLabel(order.status)}</SelectItem> : null}
            {fulfillmentStatuses.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button ref={updateButton} type="button" disabled={update.isPending || selected === order.status || !isSupportedStatus} onClick={() => {
          if (selected === 'cancelled') setConfirmOpen(true)
          else void save().catch(() => undefined)
        }}>{update.isPending ? 'Updating…' : 'Update status'}</Button>
      </div>
      <p className="text-xs text-text-secondary">Sent to the website before this order is updated. Website notifications and fulfillment rules may run. No payment or refund is initiated here.</p>
      {error ? <p role="alert" className="text-sm text-rejected-text">{error}</p> : null}
      <ConfirmDialog open={confirmOpen} onOpenChange={setConfirmOpen} onCloseAutoFocus={(event) => { event.preventDefault(); updateButton.current?.focus() }} title={`Cancel order #${order.number}?`} description="This changes the order to cancelled on the website and may trigger customer notifications and website stock rules. It does not issue a refund." confirmLabel="Cancel order" variant="destructive" isLoading={update.isPending} onConfirm={save} />
    </div>
  )
}
