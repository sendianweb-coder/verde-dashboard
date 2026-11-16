import type { ColumnDef } from '@tanstack/react-table'
import { FileText } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'

import { ProjectSectionFilter } from '@/components/shared/projects/ProjectSectionFilter'
import { ProjectSectionTable, type PageParams } from '@/components/shared/projects/ProjectSectionTable'
import { Button } from '@/components/ui/button'
import {
  activityDirection,
  activityOrderRoute,
  activityQuantitySign,
  activityRequestRoute,
} from '@/lib/projectHub/activity'
import { ACTIVITY_LABELS, activityDirectionLabel } from '@/lib/projectHub/labels'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import type { ProjectActivityRow } from '@/types/projectHub'

const ACTIVITY_TYPE_FILTER_OPTIONS = [
  { value: '', label: 'All types' },
  ...Object.entries(ACTIVITY_LABELS).map(([value, label]) => ({ value, label })),
]

export function ProjectActivityTable({
  projectId,
  data,
  isLoading,
  error,
  params,
  searchValue,
  onSearchChange,
  onSearchCommit,
  typeFilter,
  onTypeFilterChange,
  onPageChange,
  onPageSizeChange,
}: {
  projectId: string
  data: ProjectActivityRow[]
  isLoading?: boolean
  error?: unknown
  params: PageParams
  searchValue?: string
  onSearchChange?: (value: string) => void
  onSearchCommit?: (value: string) => void
  typeFilter?: string
  onTypeFilterChange?: (type: string) => void
  onPageChange?: (pageIndex: number) => void
  onPageSizeChange?: (pageSize: number) => void
}) {
  // Links resolve through the signed-in role's route tree; other roles get no link.
  const role = useAuthStore((state) => state.user?.role)
  const columns = useMemo<Array<ColumnDef<ProjectActivityRow>>>(() => [
    {
      accessorKey: 'eventDate',
      header: 'Date',
      cell: ({ row }) => <span className="text-sm tabular-nums text-text-secondary">{formatEventDate(row.original.eventDate)}</span>,
    },
    {
      accessorKey: 'productName',
      header: 'Product',
      cell: ({ row }) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-text-primary">{row.original.productName}</p>
          <p className="text-xs text-text-muted">SKU {row.original.sku}</p>
        </div>
      ),
    },
    {
      accessorKey: 'kind',
      header: 'Type',
      cell: ({ row }) => (
        <span className="inline-flex rounded-md border border-border bg-surface px-2 py-0.5 text-xs font-medium text-text-secondary">
          {activityDirectionLabel(row.original.kind, activityDirection(row.original, projectId) === 'out')}
        </span>
      ),
    },
    {
      accessorKey: 'quantity',
      header: 'Qty',
      cell: ({ row }) => {
        const direction = activityDirection(row.original, projectId)
        return (
          <span className={cn('text-sm font-medium tabular-nums', direction === 'out' ? 'text-error' : 'text-approved-text')}>
            {activityQuantitySign(direction)}{row.original.quantity}
          </span>
        )
      },
    },
    {
      accessorKey: 'approvedByName',
      header: 'Approved by',
      cell: ({ row }) => <span className="text-sm text-text-secondary">{row.original.approvedByName ?? 'Not recorded'}</span>,
    },
    {
      accessorKey: 'requestedByName',
      header: 'Requested by',
      cell: ({ row }) => <span className="text-sm text-text-secondary">{row.original.requestedByName ?? 'Not recorded'}</span>,
    },
    {
      id: 'source',
      header: '',
      cell: ({ row }) => {
        const { requestId, orderId } = row.original
        const requestRoute = requestId ? activityRequestRoute(role, requestId) : null
        const orderRoute = orderId ? activityOrderRoute(role, orderId) : null
        const route = requestRoute ?? orderRoute
        if (!route) return null
        const label = requestRoute ? `Open request ${requestId}` : `Open order ${orderId}`
        return (
          <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5" asChild>
            <Link to={route} title={label} aria-label={label}>
              <FileText className="size-4" />
              {requestRoute ? 'Request' : 'Order'}
            </Link>
          </Button>
        )
      },
    },
  ], [projectId, role])

  return (
    <ProjectSectionTable
      data={data}
      columns={columns}
      getRowId={(row) => row.eventId}
      isLoading={isLoading}
      error={error}
      errorTitle="Unable to load movement history"
      emptyTitle="No movements recorded"
      emptyDescription="Product movements for this project will appear here."
      searchPlaceholder="Search activity..."
      searchValue={searchValue}
      onSearchChange={onSearchChange}
      onSearchCommit={onSearchCommit}
      onPageChange={onPageChange}
      onPageSizeChange={onPageSizeChange}
      params={params}
      filters={onTypeFilterChange ? (
        <ProjectSectionFilter
          dropdownLabel="Type"
          options={ACTIVITY_TYPE_FILTER_OPTIONS}
          value={typeFilter ?? ''}
          onChange={onTypeFilterChange}
        />
      ) : undefined}
    />
  )
}

const dateFormatter = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
function formatEventDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Unknown' : dateFormatter.format(date)
}
