import { useCallback, useRef, useState } from 'react'

import { getProjectOptions } from '@/api/projects.api'
import MultipleSelector, { type Option } from '@/components/ui/multi-select'
import type { ProjectOption } from '@/types/project'

export const PROJECT_OPTION_PAGE_SIZE = 20

interface ProjectOptionSelectProps {
  id: string
  value: string
  selectedOption: ProjectOption | null
  disabled?: boolean
  onChange: (option: ProjectOption | null) => void
}

const toOption = (project: ProjectOption): Option => ({ value: project.id, label: project.name })

export function ProjectOptionSelect({ id, value, selectedOption, disabled = false, onChange }: ProjectOptionSelectProps) {
  const selected = selectedOption?.id === value ? [toOption(selectedOption)] : []
  const requestRef = useRef<{ seq: number; controller: AbortController | null }>({ seq: 0, controller: null })
  const paginationRef = useRef({ term: '', loaded: 0, total: 0 })
  const [pagination, setPagination] = useState({ loaded: 0, total: 0 })

  const fetchPage = useCallback(async (rawSearch: string, offset: number) => {
    const term = rawSearch.trim()
    const seq = ++requestRef.current.seq
    requestRef.current.controller?.abort()
    const controller = new AbortController()
    requestRef.current.controller = controller
    const response = await getProjectOptions(
      { search: term || undefined, limit: PROJECT_OPTION_PAGE_SIZE, offset },
      controller.signal,
    )
    if (seq !== requestRef.current.seq || controller.signal.aborted) return null
    return { term, options: response.data.map(toOption), received: response.data.length, total: response.pagination.total }
  }, [])

  const handleSearch = useCallback(async (search: string) => {
    const page = await fetchPage(search, 0)
    if (!page) return []
    paginationRef.current = { term: page.term, loaded: page.received, total: page.total }
    setPagination({ loaded: page.received, total: page.total })
    return page.options
  }, [fetchPage])

  const handleLoadMore = useCallback(async () => {
    const { term, loaded } = paginationRef.current
    const page = await fetchPage(term, loaded)
    if (!page) return []
    const nextLoaded = loaded + page.received
    const total = page.received === 0 ? nextLoaded : page.total
    paginationRef.current = { term, loaded: nextLoaded, total }
    setPagination({ loaded: nextLoaded, total })
    return page.options
  }, [fetchPage])

  return (
    <MultipleSelector
      key={selected.length ? 'selected' : 'empty'}
      value={selected}
      defaultOptions={selected}
      maxSelected={1}
      hideClearAllButton
      disabled={disabled}
      placeholder="Search projects..."
      commandProps={{ label: 'Select project' }}
      inputProps={{ id, 'aria-label': 'Search projects', className: selected.length ? 'hidden' : undefined }}
      loadingIndicator={<p className="px-2 py-3 text-sm text-text-secondary" role="status">Loading projects...</p>}
      errorIndicator={<p className="px-2 py-3 text-sm text-error" role="alert">Unable to load projects.</p>}
      emptyIndicator={<p className="text-center text-sm text-text-secondary">No projects found.</p>}
      onSearch={handleSearch}
      onLoadMore={handleLoadMore}
      hasMore={pagination.loaded < pagination.total}
      loadMoreLabel="Load more projects"
      triggerSearchOnFocus
      onChange={(options) => {
        const option = options[0]
        onChange(option ? { id: option.value, name: option.label } : null)
      }}
      className="w-full"
    />
  )
}
