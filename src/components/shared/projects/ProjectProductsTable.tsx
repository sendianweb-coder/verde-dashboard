import type { ColumnDef } from '@tanstack/react-table'
import { useMemo } from 'react'

import { ProjectSectionTable, type PageParams } from '@/components/shared/projects/ProjectSectionTable'
import type { ProjectProductRow } from '@/types/projectHub'

function Qty({ value }: { value: number }) {
  return <span className={`text-sm tabular-nums ${value > 0 ? 'text-text-primary' : 'text-text-muted'}`}>{value}</span>
}

/** Recorded movements only — usage, waste and physical counts may not be captured. */
export function ProjectProductsTable({
  data,
  error,
  isLoading,
  params,
  searchValue,
  onSearchChange,
  onSearchCommit,
  onPageChange,
  onPageSizeChange,
}: {
  data: ProjectProductRow[]
  error?: unknown
  isLoading?: boolean
  params: PageParams
  searchValue?: string
  onSearchChange?: (value: string) => void
  onSearchCommit?: (value: string) => void
  onPageChange?: (pageIndex: number) => void
  onPageSizeChange?: (pageSize: number) => void
}) {
  const columns = useMemo<Array<ColumnDef<ProjectProductRow>>>(
    () => [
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
      { accessorKey: 'pickedUpQuantity', header: 'From warehouse', cell: ({ row }) => <Qty value={row.original.pickedUpQuantity} /> },
      { accessorKey: 'returnedQuantity', header: 'Returned', cell: ({ row }) => <Qty value={row.original.returnedQuantity} /> },
      { accessorKey: 'transferInQuantity', header: 'From sites', cell: ({ row }) => <Qty value={row.original.transferInQuantity} /> },
      { accessorKey: 'transferOutQuantity', header: 'To sites', cell: ({ row }) => <Qty value={row.original.transferOutQuantity} /> },
    ],
    [],
  )
  return (
    <div className="grid gap-2">
      <p className="text-xs font-medium text-text-muted">Recorded movements only — not a physical stock count.</p>
      <ProjectSectionTable
        data={data}
        columns={columns}
        getRowId={(row) => row.productId}
        isLoading={isLoading}
        error={error}
        errorTitle="Unable to load product movements"
        emptyTitle="No movements recorded"
        emptyDescription="Products with recorded movements for this project will appear here."
        searchPlaceholder="Search products..."
        searchValue={searchValue}
        onSearchChange={onSearchChange}
        onSearchCommit={onSearchCommit}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        params={params}
      />
    </div>
  )
}
