import { useEffect, useRef } from 'react'

import { PROJECT_PAGE_SIZE, pageToOffset, type ProjectSectionListState } from '@/lib/projectHub/pagination'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import type { ProjectPageQuery } from '@/types/projectHub'

export type ProjectListSectionKey = 'products' | 'history'

/** Debounce for committed searches; Enter and blur commit immediately. */
const SEARCH_COMMIT_DELAY_MS = 350

export interface ProjectSectionList extends ProjectSectionListState {
  /** Visible search text while typing; `search` is the committed term driving queries. */
  searchDraft: string
}

function createSectionList(): ProjectSectionList {
  return { limit: PROJECT_PAGE_SIZE, offset: 0, search: '', searchDraft: '' }
}

function createSectionLists(): Record<ProjectListSectionKey, ProjectSectionList> {
  return {
    products: createSectionList(),
    history: createSectionList(),
  }
}

/**
 * Per-section list state for the project detail page: page size, offset, committed
 * search and type filters are tracked independently for products and movement history.
 * Runs on demand per section, so sections only fetch when open.
 */
export function useProjectSectionLists() {
  const [sections, setSections] = usePageSessionState<Record<ProjectListSectionKey, ProjectSectionList>>('project-section-lists', createSectionLists())
  const searchTimers = useRef<Partial<Record<ProjectListSectionKey, number>>>({})

  useEffect(() => () => {
    for (const timer of Object.values(searchTimers.current)) {
      window.clearTimeout(timer)
    }
  }, [])

  /** Clear every section (search, page, filters) — used when the page mounts for another project. */
  const resetSections = () => setSections(createSectionLists())

  /** Move a section to a page index (server offset = index × page size). */
  const setSectionPage = (key: ProjectListSectionKey, pageIndex: number) => {
    setSections((previous) => ({
      ...previous,
      [key]: { ...previous[key], offset: pageToOffset(pageIndex, previous[key].limit) },
    }))
  }

  /** Change rows per page and restart on page one. */
  const setSectionPageSize = (key: ProjectListSectionKey, pageSize: number) => {
    setSections((previous) => {
      const current = previous[key]
      const limit = Number.isFinite(pageSize) && pageSize > 0 ? Math.floor(pageSize) : current.limit
      return { ...previous, [key]: { ...current, limit, offset: 0 } }
    })
  }

  /** Commit search text immediately (Enter/blur) and return to page one. */
  const commitSectionSearch = (key: ProjectListSectionKey, value: string) => {
    window.clearTimeout(searchTimers.current[key])
    setSections((previous) => {
      const current = previous[key]
      // Same committed text is a no-op (e.g. blur after the debounce already ran).
      if (current.search === value) return previous
      return { ...previous, [key]: { ...current, search: value, offset: 0 } }
    })
  }

  /** Update the visible search draft; the committed search follows after the debounce. */
  const setSectionSearchDraft = (key: ProjectListSectionKey, value: string) => {
    window.clearTimeout(searchTimers.current[key])
    searchTimers.current[key] = window.setTimeout(() => commitSectionSearch(key, value), SEARCH_COMMIT_DELAY_MS)
    setSections((previous) => ({ ...previous, [key]: { ...previous[key], searchDraft: value } }))
  }

  /** Filter change: dropdowns emit plain strings; invalid values simply match nothing on the server. */
  const setSectionStatus = (key: ProjectListSectionKey, status: string) => {
    setSections((previous) => ({
      ...previous,
      [key]: { ...previous[key], status: (status || undefined) as ProjectPageQuery['status'], offset: 0 },
    }))
  }

  const setSectionType = (key: ProjectListSectionKey, type: string) => {
    setSections((previous) => ({
      ...previous,
      [key]: { ...previous[key], type: (type || undefined) as ProjectPageQuery['type'], offset: 0 },
    }))
  }

  return { sections, resetSections, setSectionPage, setSectionPageSize, setSectionSearchDraft, commitSectionSearch, setSectionStatus, setSectionType }
}
