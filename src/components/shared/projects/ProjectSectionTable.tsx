import type { ColumnDef } from '@tanstack/react-table'
import type { ReactNode } from 'react'

import { DataTable } from '@/components/shared/DataTable'
import { getErrorMessage } from '@/lib/errors'
import { offsetToPage, pageCountFor } from '@/lib/projectHub/pagination'

/** Server pagination of one project section, echoed in responses and derived per section. */
export interface PageParams { limit: number; offset: number; total: number }

interface ProjectSectionTableProps<TData> {
  data: TData[]
  columns: Array<ColumnDef<TData>>
  getRowId: (row: TData) => string
  params: PageParams
  isLoading?: boolean
  error?: unknown
  errorTitle: string
  emptyTitle: string
  emptyDescription: string
  searchPlaceholder?: string
  searchValue?: string
  onSearchChange?: (value: string) => void
  onSearchCommit?: (value: string) => void
  onPageChange?: (pageIndex: number) => void
  onPageSizeChange?: (pageSize: number) => void
  filters?: ReactNode
}

/**
 * Shared DataTable shell for project hub sections: server-side pagination
 * (controlled page index derived from the offset), optional server search,
 * and loading/error/empty states stay identical across sections.
 */
export function ProjectSectionTable<TData>({
  data,
  columns,
  getRowId,
  params,
  isLoading = false,
  error,
  errorTitle,
  emptyTitle,
  emptyDescription,
  searchPlaceholder,
  searchValue,
  onSearchChange,
  onSearchCommit,
  onPageChange,
  onPageSizeChange,
  filters,
}: ProjectSectionTableProps<TData>) {
  return (
    <DataTable
      data={data}
      columns={columns}
      getRowId={getRowId}
      isLoading={isLoading}
      hasError={Boolean(error)}
      errorTitle={errorTitle}
      errorDescription={error ? getErrorMessage(error, { context: 'load' }) : undefined}
      emptyTitle={emptyTitle}
      emptyDescription={emptyDescription}
      searchPlaceholder={searchPlaceholder}
      searchValue={searchValue}
      enableSearch={Boolean(onSearchChange)}
      manualPagination
      pageIndex={offsetToPage(params.offset, params.limit)}
      pageSize={params.limit}
      pageCount={pageCountFor(params.total, params.limit)}
      totalResults={params.total}
      hidePagination={params.total <= params.limit}
      onSearchChange={onSearchChange}
      onSearchCommit={onSearchCommit}
      onPageChange={onPageChange}
      onPageSizeChange={onPageSizeChange}
      filters={filters}
    />
  )
}
