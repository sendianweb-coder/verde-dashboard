import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useUpdateWebsiteOrderStatus } from '@/hooks/useWebsiteOrders'
import { getErrorMessage } from '@/lib/errors'
import { fulfillmentStatuses, websiteOrderStatusLabel } from '@/lib/websiteOrders'
import type { WebsiteOrderStatus, WebsiteOrderSummary } from '@/types/websiteOrder'

export function WebsiteOrderStatusControl({ order }: { order: WebsiteOrderSummary }) {
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState(order.status)
  const [statusChanged, setStatusChanged] = useState(false)
  const [confirmingCancellation, setConfirmingCancellation] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [previousStatus, setPreviousStatus] = useState(order.status)
  const update = useUpdateWebsiteOrderStatus()
  const isSupportedStatus = fulfillmentStatuses.some((option) => option.value === selected)

  if (previousStatus !== order.status) {
    setPreviousStatus(order.status)
    setSelected(order.status)
    setConfirmingCancellation(false)
    setError(null)
    if (open) setStatusChanged(true)
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setSelected(order.status)
      setStatusChanged(false)
      setConfirmingCancellation(false)
      setError(null)
    }
    setOpen(nextOpen)
  }

  const save = async () => {
    if (!isSupportedStatus || update.isPending || selected === order.status) return
    setError(null)
    try {
      const result = await update.mutateAsync({ id: order.id, status: selected as WebsiteOrderStatus })
      if (result.status === selected) toast.success(`Order updated to ${websiteOrderStatusLabel(result.status)}`)
      else toast.warning(`Website status is now ${websiteOrderStatusLabel(result.status)}. Review the latest order before changing it again.`)
      setOpen(false)
    } catch (cause) {
      const message = getErrorMessage(cause, { context: 'update' })
      setError(message)
      toast.error(message)
    }
  }

  const handleSubmit = () => {
    if (selected === 'cancelled' && !confirmingCancellation) {
      setConfirmingCancellation(true)
      return
    }
    void save()
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild><Button type="button" className="flex-1 bg-brand-700 hover:bg-brand-700 sm:flex-none">Update fulfillment status</Button></DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Update fulfillment status</DialogTitle>
          <DialogDescription>Order #{order.number}. The selected status is sent to the website. This does not initiate a payment or refund.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="website-order-status" className="text-sm font-medium text-text-primary">New status</label>
            <Select value={selected} onValueChange={(value) => { setSelected(value); setConfirmingCancellation(false); setError(null) }} disabled={update.isPending}>
              <SelectTrigger id="website-order-status" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {!fulfillmentStatuses.some((option) => option.value === order.status) ? <SelectItem value={order.status} disabled>{websiteOrderStatusLabel(order.status)}</SelectItem> : null}
                {fulfillmentStatuses.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <p aria-live="polite" className="text-sm text-text-secondary">{selected === order.status ? 'Choose a different status to continue.' : <>Change from <strong>{websiteOrderStatusLabel(order.status)}</strong> to <strong>{websiteOrderStatusLabel(selected)}</strong>. Payment record remains unchanged.</>}</p>
          {statusChanged ? <p role="status" className="text-sm text-text-secondary">The order status changed while this dialog was open. Review the latest status before continuing.</p> : null}
          {selected === 'cancelled' ? (
            <div className="rounded-lg border border-warning bg-pending-bg p-3 text-sm text-pending-text">
              <p className="flex items-start gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>This changes the order to cancelled on the website and may trigger customer notifications and website stock rules. It does not issue a refund.</span></p>
              {confirmingCancellation ? <p className="mt-2 font-semibold">Select “Confirm cancellation” again to proceed.</p> : null}
            </div>
          ) : null}
          {error ? <p role="alert" className="text-sm text-rejected-text">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={update.isPending} onClick={() => handleOpenChange(false)}>{confirmingCancellation ? 'Keep order' : 'Cancel'}</Button>
          <Button type="button" variant={selected === 'cancelled' && confirmingCancellation ? 'destructive' : 'default'} className={selected === 'cancelled' && confirmingCancellation ? undefined : 'bg-brand-700 hover:bg-brand-700'} disabled={update.isPending || selected === order.status || !isSupportedStatus} onClick={handleSubmit}>
            {update.isPending ? 'Updating…' : selected === 'cancelled' ? confirmingCancellation ? 'Confirm cancellation' : 'Review cancellation' : 'Confirm update'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
