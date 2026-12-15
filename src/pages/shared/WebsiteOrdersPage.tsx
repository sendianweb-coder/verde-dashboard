import type { ColumnDef } from '@tanstack/react-table'
import { ArrowUpRight, Package, RefreshCw } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'

import { PageHeader } from '@/components/layout/PageHeader'
import { DataTable } from '@/components/shared/DataTable'
import { WebsiteOrderStatusBadge } from '@/components/shared/orders/WebsiteOrderStatusBadge'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useImportWebsiteOrders, useWebsiteOrders } from '@/hooks/useWebsiteOrders'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { getErrorMessage } from '@/lib/errors'
import { hasAdminPowers } from '@/lib/roles'
import { formatWebsiteDate, formatWebsiteMoney, fulfillmentStatuses, websitePaymentLabel } from '@/lib/websiteOrders'
import { useAuthStore } from '@/store/authStore'
import type { WebsiteOrderSummary } from '@/types/websiteOrder'

export function WebsiteOrdersPage() {
  const role = useAuthStore((state) => state.role)
  const canManage = role === 'STORE_KEEPER' || hasAdminPowers(role)
  const basePath = role === 'STORE_KEEPER' ? '/store-keeper/orders' : '/admin/orders'
  const [search, setSearch] = usePageSessionState('website-order-search', '')
  const [status, setStatus] = usePageSessionState('website-order-status', 'all', true, (value) => typeof value === 'string' && (value === 'all' || fulfillmentStatuses.some((option) => option.value === value) || ['refunded', 'failed', 'checkout-draft'].includes(value)) ? value : null)
  const [pageIndex, setPageIndex] = usePageSessionState('website-order-page', 0, true, (value) => typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null)
  const [pageSize, setPageSize] = usePageSessionState('website-order-page-size', 20, true, (value) => typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 500 ? value : null)
  const params = { offset: pageIndex * pageSize, limit: pageSize, search: search.trim() || undefined, status: status === 'all' ? undefined : status }
  const ordersQuery = useWebsiteOrders(params)
  const importOrders = useImportWebsiteOrders()
  const columns = useMemo<Array<ColumnDef<WebsiteOrderSummary>>>(() => [
    {
      accessorKey: 'number', header: 'Order',
      cell: ({ row: { original: order } }) => (
        <Link to={`${basePath}/${order.id}`} className="group flex items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-600">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-text-muted"><Package className="size-4" aria-hidden="true" /></span>
          <span><span className="block font-medium text-text-primary group-hover:underline">#{order.number}</span><span className="text-xs text-text-muted">Website order</span></span>
        </Link>
      ),
    },
    {
      id: 'customer', header: 'Customer',
      cell: ({ row: { original: order } }) => <div className="max-w-56"><p className="font-medium text-text-primary">{order.customer.name || 'Guest customer'}</p><p className="break-all text-xs text-text-muted">{order.customer.email || order.customer.phone || 'Contact not provided'}</p></div>,
    },
    { id: 'items', header: 'Quantity', cell: ({ row }) => <span className="tabular-nums">{row.original.itemCount}</span> },
    { id: 'date', header: 'Date', cell: ({ row }) => <span className="whitespace-nowrap text-text-secondary tabular-nums">{formatWebsiteDate(row.original.dateCreated)}</span> },
    {
      id: 'payment', header: 'Payment',
      cell: ({ row: { original: order } }) => <div><p className="text-text-primary">{order.payment.methodTitle || order.payment.methodId || 'Not provided'}</p><p className="text-xs text-text-muted">{websitePaymentLabel(order)}</p></div>,
    },
    { accessorKey: 'status', header: 'Status', cell: ({ row }) => <WebsiteOrderStatusBadge status={row.original.status} /> },
    { id: 'total', header: 'Total', cell: ({ row }) => <span className="whitespace-nowrap font-medium tabular-nums">{formatWebsiteMoney(row.original.totals.total, row.original.currency)}</span> },
    {
      id: 'view', header: 'Details',
      cell: ({ row }) => <Button asChild variant="ghost" size="sm"><Link to={`${basePath}/${row.original.id}`} aria-label={`View order ${row.original.number}`}>View<ArrowUpRight className="size-4" aria-hidden="true" /></Link></Button>,
    },
  ], [basePath])

  const pagination = ordersQuery.data?.pagination
  return (
    <section className="space-y-5">
      <PageHeader title="Orders" subtitle={canManage ? 'Review website orders and keep fulfillment up to date.' : 'Review website orders. Status changes are managed by shopkeepers and administrators.'} action={
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" disabled={ordersQuery.isFetching} onClick={() => void ordersQuery.refetch()}><RefreshCw className="size-4" aria-hidden="true" />Refresh list</Button>
          {canManage ? <Button type="button" disabled={importOrders.isPending} onClick={() => importOrders.mutate()}>{importOrders.isPending ? 'Importing orders…' : importOrders.progress?.nextPage ? 'Continue import' : 'Import from website'}</Button> : null}
        </div>
      } />
      {canManage ? (
        <div className="space-y-2 text-sm">
          <p className="text-text-secondary">Import existing orders from the website. New orders arrive through the configured WooCommerce order webhooks.</p>
          <div role="status" className="flex flex-wrap items-center gap-3 text-text-secondary">
            {importOrders.progress ? <span>Imported page {importOrders.progress.page} of {importOrders.progress.totalPages || 1}.{importOrders.progress.nextPage === null ? ' Import complete.' : ''}</span> : null}
            {importOrders.isPending ? <><span>The current page will finish before stopping.</span><Button type="button" variant="secondary" size="sm" onClick={importOrders.stop}>Stop import</Button></> : null}
          </div>
          {importOrders.isError ? <p role="alert" className="text-rejected-text">{getErrorMessage(importOrders.error, { context: 'load' })} Orders imported before the error are retained. Use the import button to retry.</p> : null}
        </div>
      ) : null}
      <DataTable
        data={ordersQuery.data?.data ?? []} columns={columns} title="Website orders"
        description="Customer, payment information, and fulfillment status from WooCommerce."
        resultsLabel="orders" searchPlaceholder="Search order number, customer, or email…"
        searchValue={search} onSearchChange={(value) => { setSearch(value); setPageIndex(0) }}
        manualPagination pageIndex={pageIndex} pageSize={pageSize}
        pageCount={Math.max(1, Math.ceil((pagination?.total ?? 0) / pageSize))} totalResults={pagination?.total ?? 0}
        onPageChange={setPageIndex} onPageSizeChange={(value) => { setPageSize(value); setPageIndex(0) }}
        getRowId={(order) => String(order.id)}
        filters={<Select value={status} onValueChange={(value) => { setStatus(value); setPageIndex(0) }}><SelectTrigger aria-label="Filter by order status" className="w-44"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem>{fulfillmentStatuses.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}<SelectItem value="refunded">Refunded</SelectItem><SelectItem value="failed">Failed</SelectItem><SelectItem value="checkout-draft">Checkout draft</SelectItem></SelectContent></Select>}
        isLoading={ordersQuery.isLoading} hasError={ordersQuery.isError}
        errorTitle="Unable to load website orders" errorDescription={getErrorMessage(ordersQuery.error, { context: 'load' })}
        emptyTitle="No website orders found" emptyDescription={search || status !== 'all' ? 'Try a different search or status filter.' : canManage ? 'Import orders from the website to load existing history. Order webhooks keep incoming orders up to date.' : 'Orders appear after a shopkeeper or administrator imports website history, or an order webhook arrives.'}
      />
    </section>
  )
}
