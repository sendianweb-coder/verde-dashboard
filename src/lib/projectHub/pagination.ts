import type { ProjectPageQuery } from '@/types/projectHub'

/** Default page size for project hub list sections; matches the server default. */
export const PROJECT_PAGE_SIZE = 20

/** Pagination/search/filter state of one project section; either filter is optional. */
export interface ProjectSectionListState {
  limit: number
  offset: number
  search: string
  type?: ProjectPageQuery['type']
  status?: ProjectPageQuery['status']
}

function sanitizePageNumber(value: number, minimum: number): number {
  const safe = Number.isFinite(value) ? Math.floor(value) : minimum
  return Math.min(Math.max(safe, minimum), 2147483647)
}

/** Offset for a zero-based page index with the section page size; corrupt sizes stay on page one. */
export function pageToOffset(pageIndex: number, pageSize: number): number {
  if (!Number.isFinite(pageSize) || pageSize < 1) return 0
  return sanitizePageNumber(pageIndex, 0) * Math.floor(pageSize)
}

/** Zero-based page index for a server offset; corrupt sizes stay on page one. */
export function offsetToPage(offset: number, pageSize: number): number {
  if (!Number.isFinite(pageSize) || pageSize < 1) return 0
  return sanitizePageNumber(Math.floor(offset / Math.floor(pageSize)), 0)
}

/** Page count with at least one (empty) page so controls stay enabled. */
export function pageCountFor(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(Math.max(sanitizePageNumber(total, 0), 0) / sanitizePageNumber(pageSize, 1)))
}

/** Search text trimmed for the server; empty input is omitted from the query. */
export function trimmedSearchTerm(search: string): string | undefined {
  const trimmed = search.trim()
  return trimmed ? trimmed : undefined
}

/** Server query for a section: omit empty search and filters, keep sane page numbers. */
export function buildProjectPageQuery(state: ProjectSectionListState): ProjectPageQuery {
  const search = trimmedSearchTerm(state.search)
  return {
    limit: sanitizePageNumber(state.limit, 1),
    offset: sanitizePageNumber(state.offset, 0),
    ...(search ? { search } : {}),
    ...(state.type ? { type: state.type } : {}),
    ...(state.status ? { status: state.status } : {}),
  }
}
