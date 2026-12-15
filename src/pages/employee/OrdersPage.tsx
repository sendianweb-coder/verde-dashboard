import type { ColumnDef } from '@tanstack/react-table'
import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'

import { PageHeader } from '@/components/layout/PageHeader'
import { DataTable } from '@/components/shared/DataTable'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'
import { useOrders } from '@/hooks/useOrders'
import { getErrorMessage } from '@/lib/errors'
import type { Order } from '@/types/order'

const dateFormatter = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

function formatAmount(value: string) {
  const amount = Number(value)

  return Number.isNaN(amount) ? 'QAR 0.00' : `QAR ${amount.toFixed(2)}`
}

export function EmployeeOrdersPage() {
  const ordersQuery = useOrders()
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedOrder = searchParams.get('order')
  const orders = ordersQuery.data ?? []
  const columns = useMemo<Array<ColumnDef<Order>>>(
    () => [
      { accessorKey: 'id', header: 'Order' },
      {
        id: 'itemCount',
        header: 'Items',
        cell: ({ row }) => <span>{row.original.items.length} items</span>,
      },
      {
        accessorKey: 'totalAmount',
        header: 'Total',
        cell: ({ row }) => <span className="tabular-nums">{formatAmount(row.original.totalAmount)}</span>,
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        accessorKey: 'createdAt',
        header: 'Date',
        cell: ({ row }) => <span className="tabular-nums text-text-secondary">{dateFormatter.format(new Date(row.original.createdAt))}</span>,
      },
    ],
    [],
  )

  return (
    <section className="space-y-6">
      <PageHeader title="Orders" subtitle="Review website orders" />

      <DataTable
        key={selectedOrder ?? 'all'}
        data={selectedOrder ? orders.filter((order) => order.id === selectedOrder) : orders}
        columns={columns}
        persistBrowsing={!selectedOrder}
        enableSearch={!selectedOrder}
        actions={selectedOrder ? (
          <Button variant="outline" size="sm" onClick={() => setSearchParams((params) => {
            params.delete('order')
            return params
          })}>Show all orders</Button>
        ) : undefined}
        title="Website Orders"
        description="Review website orders available to you."
        resultsLabel="orders"
        searchPlaceholder="Search orders..."
        getRowId={(order) => order.id}
        isLoading={ordersQuery.isLoading}
        hasError={ordersQuery.isError}
        errorTitle="Unable to load orders"
        errorDescription={getErrorMessage(ordersQuery.error, { context: 'load' })}
        emptyTitle="No orders found"
        emptyDescription="Website orders will appear here when they are available."
      />
    </section>
  )
}
