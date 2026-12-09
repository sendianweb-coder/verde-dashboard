import type { ColumnDef } from '@tanstack/react-table'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'

import { PageHeader } from '@/components/layout/PageHeader'
import { DataTable } from '@/components/shared/DataTable'
import { EmptyState } from '@/components/shared/EmptyState'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { WebsiteOrderStatusBadge } from '@/components/shared/orders/WebsiteOrderStatusBadge'
import { WebsiteOrderStatusControl } from '@/components/shared/orders/WebsiteOrderStatusControl'
import { Button } from '@/components/ui/button'
import { useWebsiteOrder } from '@/hooks/useWebsiteOrders'
import { sumDecimals } from '@/lib/accountsDecimal'
import { getErrorMessage } from '@/lib/errors'
import { hasAdminPowers } from '@/lib/roles'
import { formatWebsiteDate, formatWebsiteMoney, websitePaymentLabel } from '@/lib/websiteOrders'
import { useAuthStore } from '@/store/authStore'
import type { WebsiteOrderAddress, WebsiteOrderItem } from '@/types/websiteOrder'

function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return <section className="min-w-0 rounded-xl border border-border bg-surface-raised p-5"><h2 className="mb-4 text-base font-semibold text-text-primary">{title}</h2>{children}</section>
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="space-y-1"><dt className="text-xs text-text-muted">{label}</dt><dd className="break-words text-sm text-text-primary">{children || 'Not provided'}</dd></div>
}

function Address({ address }: { address: WebsiteOrderAddress }) {
  const lines = [
    [address.firstName, address.lastName].filter(Boolean).join(' '), address.company, address.address1, address.address2,
    [address.city, address.state, address.postcode].filter(Boolean).join(', '), address.country,
  ].filter(Boolean)
  return <div className="space-y-3 text-sm text-text-secondary"><address className="not-italic">{lines.length ? lines.map((line, index) => <p key={index}>{line}</p>) : 'Address not provided'}</address>{address.email ? <p className="break-all">{address.email}</p> : null}{address.phone ? <p>{address.phone}</p> : null}</div>
}

export function WebsiteOrderDetailPage() {
  const { id } = useParams()
  const orderId = Number(id)
  const role = useAuthStore((state) => state.role)
  const canManage = role === 'STORE_KEEPER' || hasAdminPowers(role)
  const basePath = role === 'STORE_KEEPER' ? '/store-keeper/orders' : '/admin/orders'
  const query = useWebsiteOrder(orderId)
  const order = query.data
  const validId = Number.isSafeInteger(orderId) && orderId > 0
  const back = <Button asChild variant="ghost" size="sm"><Link to={basePath}><ArrowLeft className="size-4" aria-hidden="true" />Back to orders</Link></Button>

  if (query.isLoading) return <section className="space-y-5">{back}<div role="status" className="space-y-3"><LoadingSpinner /><p className="text-center text-sm text-text-secondary">Loading order details…</p></div></section>
  if (!validId || !order) return <section className="space-y-5">{back}<EmptyState title="Unable to load order" description={!validId ? 'The order ID is invalid.' : getErrorMessage(query.error, { context: 'load' })} />{validId ? <Button type="button" variant="secondary" onClick={() => void query.refetch()}>Try again</Button> : null}</section>

  const money = (amount: string | null | undefined) => formatWebsiteMoney(amount, order.currency)
  const itemMoney = (amount: string | null) => money(amount).replace(`${order.currency} `, '')
  const itemColumns: Array<ColumnDef<WebsiteOrderItem>> = [
    { id: 'product', header: 'Product', cell: ({ row: { original: item } }) => <div className="max-w-80"><p className="font-medium text-text-primary">{item.name || 'Unnamed item'}</p><p className="mt-1 text-xs text-text-muted">{item.sku ? `SKU ${item.sku}` : 'SKU not provided'}{item.productId ? ` · Product ${item.productId}` : ''}{item.variationId ? ` · Variation ${item.variationId}` : ''}</p></div> },
    { accessorKey: 'quantity', header: 'Qty', cell: ({ row }) => <span className="tabular-nums">{row.original.quantity ?? '—'}</span> },
    { id: 'unitPrice', header: 'Unit price', cell: ({ row }) => <span className="whitespace-nowrap tabular-nums">{itemMoney(row.original.unitPrice)}</span> },
    { id: 'subtotal', header: 'Subtotal', cell: ({ row }) => <span className="whitespace-nowrap tabular-nums">{itemMoney(row.original.subtotal)}</span> },
    { id: 'tax', header: 'Tax', cell: ({ row }) => <span className="whitespace-nowrap tabular-nums">{itemMoney(row.original.totalTax)}</span> },
    { id: 'total', header: 'Line total', cell: ({ row }) => <span className="whitespace-nowrap font-medium tabular-nums">{itemMoney(row.original.total)}</span> },
  ]
  const itemsSubtotal = order.lineItems.every((item) => item.subtotal !== null) ? sumDecimals(order.lineItems.map((item) => item.subtotal)) : null

  return (
    <section className="space-y-5">
      {back}
      <PageHeader title={`Order #${order.number}`} subtitle={`Website order · ${formatWebsiteDate(order.dateCreated, true)}`} action={<Button type="button" variant="secondary" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw className="size-4" aria-hidden="true" />Refresh details</Button>} />
      {query.isRefetchError ? <p role="alert" className="text-sm text-rejected-text">Details could not be refreshed. The last loaded order is shown.</p> : null}
      <DetailSection title="Order overview">
        <div className="grid gap-6 lg:grid-cols-2">
          <dl className="grid grid-cols-2 gap-4">
            <Field label="Fulfillment"><WebsiteOrderStatusBadge status={order.status} /></Field>
            <Field label="Order total"><span className="font-semibold tabular-nums">{money(order.totals.total)}</span></Field>
            <Field label="Quantity">{order.itemCount} units across {order.lineItems.length} {order.lineItems.length === 1 ? 'line item' : 'line items'}</Field>
            <Field label="Website order ID">{order.id}</Field>
            <Field label="Last modified">{formatWebsiteDate(order.dateModified, true)}</Field>
            <Field label="Completed">{formatWebsiteDate(order.dateCompleted, true)}</Field>
          </dl>
          {canManage ? <WebsiteOrderStatusControl key={`${order.id}-${order.status}`} order={order} /> : <p className="self-center text-sm text-text-secondary">Read-only access. Shopkeepers and administrators can update order statuses.</p>}
        </div>
      </DetailSection>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <div className="min-w-0 space-y-5">
          <DataTable data={order.lineItems} columns={itemColumns} title="Ordered items" description={`All amounts in ${order.currency}. Subtotals are before discounts; line totals exclude tax.`} enableSearch={false} hidePagination initialPageSize={Math.max(1, order.lineItems.length)} getRowId={(item, index) => String(item.id ?? index)} emptyTitle="No line items provided" emptyDescription="This order contains no imported product lines." />
          <div className="grid gap-5 md:grid-cols-2">
            <DetailSection title="Billing address"><Address address={order.billing} /></DetailSection>
            <DetailSection title="Shipping address"><Address address={order.shipping} /></DetailSection>
          </div>
          <DetailSection title="Customer note"><p className="whitespace-pre-wrap break-words text-sm text-text-secondary">{order.customerNote || 'No customer note provided.'}</p></DetailSection>
          {order.shippingLines.length || order.feeLines.length || order.couponLines.length || order.taxLines.length ? (
            <DetailSection title="Shipping, discounts & taxes">
              <div className="space-y-5 text-sm">
                {order.shippingLines.length ? <div><h3 className="mb-2 font-medium">Shipping methods</h3>{order.shippingLines.map((line, index) => <div key={index} className="flex flex-wrap justify-between gap-2 py-1 text-text-secondary"><span>{line.methodTitle || line.methodId || 'Shipping'}</span><span className="tabular-nums">{money(line.total)} · Tax {money(line.totalTax)}</span></div>)}</div> : null}
                {order.feeLines.length ? <div><h3 className="mb-2 font-medium">Fees</h3>{order.feeLines.map((line, index) => <div key={index} className="flex flex-wrap justify-between gap-2 py-1 text-text-secondary"><span>{line.name || 'Fee'}{line.taxStatus ? ` · ${line.taxStatus}` : ''}</span><span className="tabular-nums">{money(line.total)} · Tax {money(line.totalTax)}</span></div>)}</div> : null}
                {order.couponLines.length ? <div><h3 className="mb-2 font-medium">Coupons</h3>{order.couponLines.map((line, index) => <div key={index} className="flex flex-wrap justify-between gap-2 py-1 text-text-secondary"><span>{line.code || 'Coupon'}</span><span className="tabular-nums">Discount {money(line.discount)} · Tax discount {money(line.discountTax)}</span></div>)}</div> : null}
                {order.taxLines.length ? <div><h3 className="mb-2 font-medium">Tax breakdown</h3>{order.taxLines.map((line, index) => <div key={line.id ?? index} className="flex flex-wrap justify-between gap-2 py-1 text-text-secondary"><span>{line.title || line.code || 'Tax'}{line.compound ? ' (compound)' : ''}</span><span className="tabular-nums">Items {money(line.total)} · Shipping {money(line.shippingTotal)}</span></div>)}</div> : null}
              </div>
            </DetailSection>
          ) : null}
        </div>
        <div className="min-w-0 space-y-5">
          <DetailSection title="Customer"><dl className="space-y-4"><Field label="Name">{order.customer.name || 'Guest customer'}</Field><Field label="Email">{order.customer.email}</Field><Field label="Phone">{order.customer.phone}</Field><Field label="Website customer ID">{order.customer.id || 'Guest checkout'}</Field></dl></DetailSection>
          <DetailSection title="Order totals"><dl className="space-y-3 text-sm">{[
            ['Items before discounts', itemsSubtotal], ['Discount', order.totals.discountTotal], ['Discount tax', order.totals.discountTax],
            ['Shipping (excl. tax)', order.totals.shippingTotal], ['Shipping tax', order.totals.shippingTax], ['Cart tax', order.totals.cartTax], ['Total tax', order.totals.totalTax],
          ].map(([label, value]) => <div key={label} className="flex justify-between gap-4"><dt className="text-text-secondary">{label}</dt><dd className="whitespace-nowrap tabular-nums">{money(value)}</dd></div>)}<div className="flex justify-between gap-4 border-t border-border pt-3 font-semibold"><dt>Total ({order.currency})</dt><dd className="whitespace-nowrap tabular-nums">{money(order.totals.total)}</dd></div></dl><p className="mt-3 text-xs text-text-muted">Totals are supplied by the website, not recalculated here. Taxes shown above may be included in other totals.</p></DetailSection>
          <DetailSection title="Payment details"><p className="mb-4 text-xs text-text-secondary">Read-only website information. No payment integration is enabled.</p><dl className="space-y-4"><Field label="Payment record">{websitePaymentLabel(order)}</Field><Field label="Method">{order.payment.methodTitle || order.payment.methodId}</Field><Field label="Transaction reference"><span className="break-all">{order.payment.transactionReference || 'Not provided'}</span></Field><Field label="Paid on website">{formatWebsiteDate(order.datePaid, true)}</Field></dl></DetailSection>
          <DetailSection title="Website synchronization"><dl className="space-y-4"><Field label="Sync state">{order.sync.status === 'synced' ? 'Synced' : order.sync.status}</Field><Field label="Last synchronized">{formatWebsiteDate(order.sync.lastSyncedAt, true)}</Field><Field label="Website version">{formatWebsiteDate(order.sync.upstreamModifiedAt, true)}</Field></dl>{order.sync.error ? <p role="alert" className="mt-3 text-sm text-rejected-text">{order.sync.error}. Import from the Orders page to reconcile website orders.</p> : null}</DetailSection>
        </div>
      </div>
    </section>
  )
}
