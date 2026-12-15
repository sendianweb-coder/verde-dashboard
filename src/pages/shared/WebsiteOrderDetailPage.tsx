import { Fragment, type ReactNode } from 'react'
import { ArrowLeft, ChevronDown, ChevronRight, Copy, LockKeyhole, RefreshCw, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { Link, useParams } from 'react-router-dom'

import { PageHeader } from '@/components/layout/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { WebsiteOrderStatusBadge } from '@/components/shared/orders/WebsiteOrderStatusBadge'
import { WebsiteOrderStatusControl } from '@/components/shared/orders/WebsiteOrderStatusControl'
import { WebsiteOrderItemImage } from '@/components/shared/orders/WebsiteOrderItemImage'
import { Button } from '@/components/ui/button'
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useWebsiteOrder } from '@/hooks/useWebsiteOrders'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { sumDecimals } from '@/lib/accountsDecimal'
import { getErrorMessage } from '@/lib/errors'
import { filterWebsiteOrderExpandedItemKeys, getWebsiteOrderLineDiscount, getWebsiteOrderLineKey, validateWebsiteOrderExpandedItemKeys } from '@/lib/websiteOrderDetail'
import { hasAdminPowers } from '@/lib/roles'
import { formatWebsiteDate, formatWebsiteMoney, websitePaymentLabel } from '@/lib/websiteOrders'
import { useAuthStore } from '@/store/authStore'
import type { WebsiteOrderAddress } from '@/types/websiteOrder'

function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return <section className="min-w-0 rounded-xl border border-border bg-surface-raised p-5"><h2 className="mb-4 text-base font-semibold text-text-primary">{title}</h2>{children}</section>
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0 space-y-1"><dt className="text-xs text-text-secondary">{label}</dt><dd className="break-words text-sm text-text-primary">{children ?? 'Not provided'}</dd></div>
}

function getAddressLines(address: WebsiteOrderAddress): string[] {
  return [
    [address.firstName, address.lastName].filter(Boolean).join(' '), address.company, address.address1, address.address2,
    [address.city, address.state, address.postcode].filter(Boolean).join(', '), address.country,
  ].filter((line): line is string => Boolean(line))
}

function Address({ address }: { address: WebsiteOrderAddress }) {
  const lines = getAddressLines(address)
  return <div className="space-y-3 text-sm text-text-secondary"><address className="not-italic">{lines.length ? lines.map((line, index) => <p key={index}>{line}</p>) : 'Address not provided'}</address>{address.email ? <p className="break-all">{address.email}</p> : null}{address.phone ? <p>{address.phone}</p> : null}</div>
}

async function copyToClipboard(value: string, label: string) {
  try {
    await navigator.clipboard.writeText(value)
    toast.success(`${label} copied to clipboard.`)
  } catch {
    toast.error(`Unable to copy ${label.toLowerCase()}. Select and copy it manually.`)
  }
}

function CopyButton({ value, label, children = 'Copy' }: { value: string | null | undefined; label: string; children?: ReactNode }) {
  const text = value?.trim()
  if (!text) return null
  return <Button type="button" variant="ghost" size="sm" aria-label={`Copy ${label}`} onClick={() => { void copyToClipboard(text, label) }}><Copy className="size-3.5" aria-hidden="true" />{children}</Button>
}

function OverviewMetric({ label, children, detail, valueClassName }: { label: string; children: ReactNode; detail?: string; valueClassName?: string }) {
  return <div className="min-w-0 bg-surface-raised p-4 sm:p-5"><dt className="text-xs font-medium text-text-secondary">{label}</dt><dd className={valueClassName ?? 'mt-1 text-sm font-semibold text-text-primary'}>{children}{detail ? <span className="mt-1 block text-xs font-normal text-text-secondary">{detail}</span> : null}</dd></div>
}

function CustomerContact({ label, value }: { label: string; value: string | null }) {
  return <div className="flex min-w-0 items-start justify-between gap-2"><div className="min-w-0"><p className="text-xs text-text-secondary">{label}</p><p className="break-all text-sm text-text-primary">{value || 'Not provided'}</p></div><CopyButton value={value} label={label.toLowerCase()} /></div>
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
  const [expandedItemKeys, setExpandedItemKeys] = usePageSessionState<string[]>(`website-order-expanded-items:${orderId}`, [], true, validateWebsiteOrderExpandedItemKeys)
  const expandedItems = new Set(filterWebsiteOrderExpandedItemKeys(expandedItemKeys, order?.lineItems ?? []))
  const back = <Button asChild variant="ghost" size="sm"><Link to={basePath}><ArrowLeft className="size-4" aria-hidden="true" />Back to orders</Link></Button>

  if (query.isLoading) return <section className="space-y-5">{back}<div role="status" className="space-y-3"><LoadingSpinner /><p className="text-center text-sm text-text-secondary">Loading order details…</p></div></section>
  if (!validId || !order) return <section className="space-y-5">{back}<EmptyState title="Unable to load order" description={!validId ? 'The order ID is invalid.' : getErrorMessage(query.error, { context: 'load' })} />{validId ? <Button type="button" variant="secondary" onClick={() => void query.refetch()}>Try again</Button> : null}</section>

  const money = (amount: string | null | undefined) => formatWebsiteMoney(amount, order.currency)
  const itemMoney = (amount: string | null) => money(amount).replace(`${order.currency} `, '')
  const lineItems = order.lineItems
  const itemsSubtotal = lineItems.length > 0 && lineItems.every((item) => item.subtotal !== null)
    ? sumDecimals(lineItems.map((item) => item.subtotal))
    : null
  const allItemsExpanded = lineItems.length > 0 && lineItems.every((item, index) => expandedItems.has(getWebsiteOrderLineKey(item, index)))
  const shippingAddressLines = getAddressLines(order.shipping)
  const shippingAddressCopy = shippingAddressLines.length
    ? [...shippingAddressLines, order.shipping.phone].filter((line): line is string => Boolean(line)).join('\n')
    : null
  const syncStatusLabel = order.sync.status === 'synced' ? 'Synced' : order.sync.status.replace(/[-_]/g, ' ')

  const toggleAllItems = () => setExpandedItemKeys(allItemsExpanded ? [] : lineItems.map(getWebsiteOrderLineKey))
  const toggleItem = (key: string) => setExpandedItemKeys((current) => current.includes(key) ? current.filter((itemKey) => itemKey !== key) : [...current, key])

  return (
    <section className="space-y-5">
      {back}
      <PageHeader
        title={`Order #${order.number}`}
        subtitle={`Website order · ${formatWebsiteDate(order.dateCreated, true)}`}
        action={<div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button className="flex-1 sm:flex-none" type="button" variant="secondary" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw className="size-4" aria-hidden="true" />Refresh details</Button>
          {canManage ? <WebsiteOrderStatusControl key={order.id} order={order} /> : <p className="w-full text-sm text-text-secondary sm:w-auto">Read-only access. Shopkeepers and administrators can update order statuses.</p>}
        </div>}
      />
      {query.isRefetchError ? <p role="alert" className="text-sm text-rejected-text">Details could not be refreshed. The last loaded order is shown.</p> : null}

      <section aria-label="Order overview" className="overflow-hidden rounded-xl border border-border bg-border">
        <dl className="grid grid-cols-2 gap-px xl:grid-cols-4">
          <OverviewMetric label="Fulfillment" detail="Website order status"><WebsiteOrderStatusBadge status={order.status} /></OverviewMetric>
          <OverviewMetric label="Payment" detail={order.payment.methodTitle || order.payment.methodId || 'Method not provided'}>{websitePaymentLabel(order)}</OverviewMetric>
          <OverviewMetric label="Order total" detail="Website total" valueClassName="mt-1 text-xl font-semibold tabular-nums text-text-primary">{money(order.totals.total)}</OverviewMetric>
          <OverviewMetric label="Ordered quantity" detail={`Across ${lineItems.length} ${lineItems.length === 1 ? 'line item' : 'line items'}`} valueClassName="mt-1 text-xl font-semibold tabular-nums text-text-primary">{order.itemCount} {order.itemCount === 1 ? 'unit' : 'units'}</OverviewMetric>
        </dl>
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.95fr)_minmax(280px,1fr)]">
        <div className="min-w-0 space-y-5">
          <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-surface-raised">
            <header className="flex flex-wrap items-start justify-between gap-3 p-5">
              <div><h2 className="text-base font-semibold text-text-primary">Ordered items</h2><p className="mt-1 text-xs text-text-secondary">{lineItems.length} {lineItems.length === 1 ? 'product' : 'products'} · All amounts in {order.currency}</p></div>
              <Button type="button" variant="ghost" size="sm" disabled={!lineItems.length} aria-expanded={allItemsExpanded} onClick={toggleAllItems}><ChevronDown className="size-4" aria-hidden="true" />{allItemsExpanded ? 'Collapse all items' : 'Expand all items'}</Button>
            </header>
            <div className="border-t border-border">
              <div role="region" aria-label="Ordered items table" tabIndex={0} className="min-w-0 overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500">
                <table className="w-full min-w-[680px] text-sm">
                  <caption className="sr-only">Ordered items for order #{order.number}</caption>
                  <TableHeader><TableRow className="bg-background hover:bg-background">
                    <TableHead scope="col">Product</TableHead>
                    <TableHead scope="col" className="text-right">Qty</TableHead>
                    <TableHead scope="col" className="text-right">Unit price</TableHead>
                    <TableHead scope="col" className="text-right">Subtotal</TableHead>
                    <TableHead scope="col" className="text-right">Tax</TableHead>
                    <TableHead scope="col" className="text-right">Line total</TableHead>
                  </TableRow></TableHeader>
                  <TableBody>
                    {lineItems.length ? lineItems.map((item, index) => {
                      const key = getWebsiteOrderLineKey(item, index)
                      const detailsId = `website-order-${order.id}-line-${index}-details`
                      const expanded = expandedItems.has(key)
                      const itemName = item.name || 'Name not provided'
                      const discount = getWebsiteOrderLineDiscount(item.subtotal, item.total)
                      return <Fragment key={key}>
                        <TableRow>
                          <TableCell className="min-w-[14rem] whitespace-normal">
                            <div className="flex min-w-0 items-start gap-3">
                              <WebsiteOrderItemImage images={item.images} productName={itemName} />
                              <div className="min-w-0">
                                <p className="font-medium text-text-primary">{itemName}</p>
                                <p className="mt-1 break-all text-xs text-text-secondary">{item.sku ? `SKU ${item.sku}` : 'SKU not provided'}{item.productId !== null ? ` · Website product #${item.productId}` : ''}{item.variationId ? ` · Variation #${item.variationId}` : ''}</p>
                                <Button type="button" variant="ghost" size="sm" className="mt-1 min-h-9 px-1" aria-expanded={expanded} aria-controls={detailsId} onClick={() => toggleItem(key)}><ChevronRight className={`size-4 transition-transform ${expanded ? 'rotate-90' : ''}`} aria-hidden="true" />Item details</Button>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{item.quantity ?? '—'}</TableCell>
                          <TableCell className="text-right tabular-nums">{itemMoney(item.unitPrice)}</TableCell>
                          <TableCell className="text-right tabular-nums">{itemMoney(item.subtotal)}</TableCell>
                          <TableCell className="text-right tabular-nums">{itemMoney(item.totalTax)}</TableCell>
                          <TableCell className="text-right font-medium tabular-nums">{itemMoney(item.total)}</TableCell>
                        </TableRow>
                        <TableRow hidden={!expanded} className="bg-background hover:bg-background">
                          <TableCell colSpan={6} className="whitespace-normal px-5 py-3">
                            <div id={detailsId} role="region" aria-label={`${itemName} order line details`} hidden={!expanded} className="grid gap-5 rounded-lg border border-border bg-surface-raised p-4 md:grid-cols-2">
                              <section>
                                <h3 className="mb-3 text-sm font-semibold text-text-primary">Product information</h3>
                                <dl className="grid gap-3 sm:grid-cols-2">
                                  <Field label="SKU">{item.sku || 'Not provided'}</Field>
                                  <Field label="Website product ID">{item.productId ?? 'Not provided'}</Field>
                                  <Field label="Website variation ID">{item.variationId || 'Not provided'}</Field>
                                  <Field label="Variant / attributes">Not provided</Field>
                                  <Field label="Pot size / plant height">Not provided</Field>
                                  <Field label="Product image">{item.images?.length ? `${item.images.length} website ${item.images.length === 1 ? 'image' : 'images'}` : 'Not provided'}</Field>
                                </dl>
                                {item.sku ? <CopyButton value={item.sku} label="SKU">Copy SKU</CopyButton> : null}
                              </section>
                              <section>
                                <h3 className="mb-3 text-sm font-semibold text-text-primary">Line item breakdown</h3>
                                <dl className="space-y-2">
                                  <Field label="Ordered quantity">{item.quantity ?? 'Not recorded'}</Field>
                                  <Field label="Unit price">{money(item.unitPrice)}</Field>
                                  <Field label="Subtotal before discounts">{money(item.subtotal)}</Field>
                                  <Field label="Line discount (derived)">{money(discount)}</Field>
                                  <Field label="Line tax">{money(item.totalTax)}</Field>
                                  <Field label="Line total (excl. tax)">{money(item.total)}</Field>
                                </dl>
                              </section>
                            </div>
                          </TableCell>
                        </TableRow>
                      </Fragment>
                    }) : <TableRow><TableCell colSpan={6} className="whitespace-normal py-8 text-center text-text-secondary">No line items provided with this order.</TableCell></TableRow>}
                  </TableBody>
                </table>
              </div>
            </div>

            <div className="grid gap-6 border-t border-border p-5 md:grid-cols-2">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-text-primary">Delivery method</h3>
                {order.shippingLines.length ? <ul className="mt-2 space-y-2 text-sm text-text-secondary">{order.shippingLines.map((line, index) => <li key={index} className="flex flex-wrap justify-between gap-2"><span>{line.methodTitle || line.methodId || 'Method not provided'}</span><span className="tabular-nums">{money(line.total)}</span></li>)}</ul> : <p className="mt-2 text-sm text-text-secondary">Not provided</p>}
                <p className="mt-3 text-xs text-text-secondary">Subtotals are before discounts. Line totals exclude tax.</p>
              </div>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-4"><dt className="text-text-secondary">Items before discounts</dt><dd className="whitespace-nowrap tabular-nums">{money(itemsSubtotal)}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-text-secondary">Discount</dt><dd className="whitespace-nowrap tabular-nums">{money(order.totals.discountTotal)}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-text-secondary">Delivery (excl. tax)</dt><dd className="whitespace-nowrap tabular-nums">{money(order.totals.shippingTotal)}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-text-secondary">Total tax</dt><dd className="whitespace-nowrap tabular-nums">{money(order.totals.totalTax)}</dd></div>
                <div className="flex justify-between gap-4 border-t border-border pt-3 font-semibold"><dt>Total ({order.currency})</dt><dd className="whitespace-nowrap tabular-nums">{money(order.totals.total)}</dd></div>
              </dl>
            </div>
            <details className="border-t border-border px-5">
              <summary className="cursor-pointer py-4 text-sm font-medium text-text-secondary">Tax breakdown, fees, coupons &amp; calculation notes</summary>
              <div className="grid gap-5 pb-5 md:grid-cols-2">
                <div>
                  <h3 className="mb-2 text-sm font-medium text-text-primary">Tax totals</h3>
                  <dl className="space-y-2"><Field label="Discount tax">{money(order.totals.discountTax)}</Field><Field label="Delivery tax">{money(order.totals.shippingTax)}</Field><Field label="Cart tax">{money(order.totals.cartTax)}</Field><Field label="Total tax">{money(order.totals.totalTax)}</Field></dl>
                  {order.taxLines.length ? <div className="mt-4 space-y-2"><h4 className="text-sm font-medium text-text-primary">Tax breakdown</h4>{order.taxLines.map((line, index) => <div key={line.id ?? index} className="flex flex-wrap justify-between gap-2 text-sm text-text-secondary"><span>{line.title || line.code || 'Tax'}{line.rateId !== null ? ` · Rate ${line.rateId}` : ''}{line.compound ? ' · Compound' : ''}</span><span className="tabular-nums">Items {money(line.total)} · Delivery {money(line.shippingTotal)}</span></div>)}</div> : <p className="mt-3 text-xs text-text-secondary">No tax breakdown supplied with this order.</p>}
                </div>
                <div className="space-y-4">
                  <div><h3 className="mb-2 text-sm font-medium text-text-primary">Delivery details</h3>{order.shippingLines.length ? order.shippingLines.map((line, index) => <div key={index} className="flex flex-wrap justify-between gap-2 text-sm text-text-secondary"><span>{line.methodTitle || line.methodId || 'Method not provided'}</span><span className="tabular-nums">{money(line.total)} · Tax {money(line.totalTax)}</span></div>) : <p className="text-sm text-text-secondary">No delivery line details supplied.</p>}</div>
                  <div><h3 className="mb-2 text-sm font-medium text-text-primary">Fees</h3>{order.feeLines.length ? order.feeLines.map((line, index) => <div key={index} className="flex flex-wrap justify-between gap-2 text-sm text-text-secondary"><span>{line.name || 'Name not provided'}{line.taxStatus ? ` · ${line.taxStatus}` : ''}</span><span className="tabular-nums">{money(line.total)} · Tax {money(line.totalTax)}</span></div>) : <p className="text-sm text-text-secondary">No fee lines supplied.</p>}</div>
                  <div><h3 className="mb-2 text-sm font-medium text-text-primary">Coupons</h3>{order.couponLines.length ? order.couponLines.map((line, index) => <div key={index} className="flex flex-wrap justify-between gap-2 text-sm text-text-secondary"><span>{line.code || 'Code not provided'}</span><span className="tabular-nums">Discount {money(line.discount)} · Tax discount {money(line.discountTax)}</span></div>) : <p className="text-sm text-text-secondary">No coupon lines supplied.</p>}</div>
                </div>
              </div>
              <p className="pb-5 text-xs text-text-secondary">Totals are supplied by the website, not recalculated here. Taxes shown may be included in other totals.</p>
            </details>
          </section>

          <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-surface-raised">
            <div className="flex flex-wrap items-start justify-between gap-3 p-5">
              <div><h2 className="text-base font-semibold text-text-primary">Delivery &amp; billing</h2><p className="mt-1 text-xs text-text-secondary">Addresses supplied by the website</p></div>
              <CopyButton value={shippingAddressCopy} label="delivery address">Copy delivery address</CopyButton>
            </div>
            <div className="grid gap-5 border-t border-border p-5 md:grid-cols-2">
              <div className="min-w-0"><h3 className="mb-3 text-sm font-semibold text-text-primary">Delivery address</h3><Address address={order.shipping} /></div>
              <div className="min-w-0 border-t border-border pt-5 md:border-l md:border-t-0 md:pl-5 md:pt-0"><h3 className="mb-3 text-sm font-semibold text-text-primary">Billing address</h3><Address address={order.billing} /></div>
            </div>
          </section>

          <DetailSection title="Customer note"><p className="whitespace-pre-wrap break-words text-sm text-text-secondary">{order.customerNote?.trim() || 'No customer note provided.'}</p></DetailSection>
        </div>

        <aside className="min-w-0 space-y-5">
          <section className="min-w-0 rounded-xl border border-border bg-surface-raised">
            <div className="flex items-center justify-between gap-3 p-5"><h2 className="text-base font-semibold text-text-primary">Payment details</h2><span className="inline-flex items-center gap-1.5 text-xs text-text-secondary"><LockKeyhole className="size-3.5" aria-hidden="true" />Read-only</span></div>
            <div className="space-y-4 border-t border-border p-5">
              <div className="rounded-lg border border-border bg-background p-3"><p className="text-sm font-semibold text-text-primary">{websitePaymentLabel(order)}</p><p className="mt-1 text-xs text-text-secondary">{order.payment.methodTitle || order.payment.methodId || 'Payment method not provided'}</p></div>
              <dl className="space-y-3">
                <Field label="Order total">{money(order.totals.total)}</Field>
                <Field label="Amount received">Not recorded</Field>
                <Field label="Outstanding amount">Not confirmed</Field>
                <Field label="Paid on website">{formatWebsiteDate(order.datePaid, true)}</Field>
              </dl>
              <details className="border-t border-border pt-3">
                <summary className="cursor-pointer text-sm font-medium text-text-secondary">Transaction &amp; collection details</summary>
                <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                  <Field label="Payment gateway">Not provided</Field>
                  <Field label="Transaction reference"><span className="break-all">{order.payment.transactionReference || 'Not provided'}</span></Field>
                  <Field label="Collection reference">Not provided</Field>
                  <Field label="Refund amount">Not provided</Field>
                </dl>
              </details>
              <details className="border-t border-border pt-3">
                <summary className="cursor-pointer text-sm font-medium text-text-secondary">Payment activity</summary>
                <p className="mt-3 text-sm text-text-secondary">No payment events supplied with this order.</p>
              </details>
              <p className="border-t border-border pt-3 text-xs text-text-secondary">Payment data is read-only here. Fulfillment updates do not initiate payments or refunds.</p>
            </div>
          </section>

          <DetailSection title="Customer">
            <div className="flex items-center gap-3"><span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-background text-text-secondary"><UserRound className="size-5" /></span><div className="min-w-0"><p className="break-words font-medium text-text-primary">{order.customer.name || 'Guest customer'}</p><p className="text-xs text-text-secondary">{order.customer.id > 0 ? `Website customer ID: ${order.customer.id}` : 'Guest checkout'}</p></div></div>
            <div className="mt-4 space-y-4 border-t border-border pt-4"><CustomerContact label="Email" value={order.customer.email} /><CustomerContact label="Phone" value={order.customer.phone} /></div>
          </DetailSection>

          <DetailSection title="Order record">
            <dl className="space-y-4"><Field label="Website order ID">{order.id}</Field><Field label="Last modified">{formatWebsiteDate(order.dateModified, true)}</Field><Field label="Completed">{formatWebsiteDate(order.dateCompleted, true)}</Field></dl>
          </DetailSection>
        </aside>
      </div>

      <details className="min-w-0 rounded-xl border border-border bg-surface-raised">
        <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 p-5 text-base font-semibold text-text-primary"><span>Website synchronization</span><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${order.sync.error ? 'bg-rejected-bg text-rejected-text' : order.sync.status === 'synced' ? 'bg-approved-bg text-approved-text' : 'bg-background text-text-secondary'}`}>{order.sync.error ? 'Sync error' : syncStatusLabel}</span></summary>
        <div className="border-t border-border p-5">
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Field label="Sync state">{syncStatusLabel}</Field><Field label="Last synchronized">{formatWebsiteDate(order.sync.lastSyncedAt, true)}</Field><Field label="Website version">{formatWebsiteDate(order.sync.upstreamModifiedAt, true)}</Field></dl>
          {order.sync.error ? <p role="alert" className="mt-4 text-sm text-rejected-text">{order.sync.error}. Import from the Orders page to reconcile website orders.</p> : null}
        </div>
      </details>
    </section>
  )
}
