import { Search } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useGlobalSearch } from '@/hooks/useGlobalSearch'
import { getErrorMessage } from '@/lib/errors'
import { getSearchResultHref, searchCategories } from '@/lib/globalSearch'
import { cn } from '@/lib/utils'
import type { UserRole } from '@/types/auth'

interface GlobalSearchProps {
  userId: string
  role: UserRole
}

export function GlobalSearch({ userId, role }: GlobalSearchProps) {
  const navigate = useNavigate()
  const id = useId()
  const containerRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const trimmedQuery = query.trim()
  const settled = trimmedQuery === debouncedQuery
  const search = useGlobalSearch(userId, role, debouncedQuery, open && settled)
  const loading = !settled || search.isFetching || search.isPending
  const results = settled && !loading && !search.isError
    ? (search.data ?? []).flatMap((result) => {
        const href = getSearchResultHref(result, role)
        return href ? [{ ...result, href }] : []
      })
    : []
  const showDropdown = open && trimmedQuery.length >= 2
  const selectedIndex = Math.min(activeIndex, Math.max(0, results.length - 1))
  const activeResult = results[selectedIndex]

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(trimmedQuery), 300)
    return () => window.clearTimeout(timer)
  }, [trimmedQuery])

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  useEffect(() => {
    if (showDropdown) {
      document.getElementById(`${id}-option-${selectedIndex}`)?.scrollIntoView({ block: 'nearest' })
    }
  }, [selectedIndex, id, showDropdown])

  const clearSearch = () => {
    setOpen(false)
    setQuery('')
    setActiveIndex(0)
  }

  return (
    <div
      ref={containerRef}
      role="search"
      className="relative w-full max-w-64 min-w-0"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
      <Input
        role="combobox"
        aria-label={role === 'ACCOUNTANT' ? 'Search projects' : 'Search products, requests, users, projects, and orders'}
        aria-expanded={showDropdown}
        aria-controls={showDropdown ? `${id}-results` : undefined}
        aria-autocomplete="list"
        aria-activedescendant={showDropdown && activeResult ? `${id}-option-${selectedIndex}` : undefined}
        placeholder={role === 'ACCOUNTANT' ? 'Search projects...' : 'Search everything...'}
        autoComplete="off"
        maxLength={100}
        value={query}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value)
          setActiveIndex(0)
          setOpen(true)
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Escape') {
            setOpen(false)
          } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setOpen(true)
            if (results.length) {
              const step = event.key === 'ArrowDown' ? 1 : -1
              setActiveIndex(open ? (selectedIndex + step + results.length) % results.length : 0)
            }
          } else if (event.key === 'Enter' && showDropdown && activeResult) {
            event.preventDefault()
            navigate(activeResult.href)
            clearSearch()
          }
        }}
        className="h-9 rounded-lg border-border bg-surface pl-9 text-base text-text-primary placeholder:text-text-muted sm:text-sm"
      />
      <span role="status" className="sr-only">
        {showDropdown ? loading ? 'Searching' : search.isError ? 'Search failed' : `${results.length} search results` : ''}
      </span>
      {showDropdown ? (
        <div className="fixed inset-x-4 top-15 z-50 overflow-hidden rounded-lg border border-border bg-surface-raised shadow-lg sm:absolute sm:inset-x-auto sm:left-0 sm:top-full sm:mt-2 sm:w-[28rem] sm:max-w-[calc(100vw-4rem)]">
          <div
            id={`${id}-results`}
            role="listbox"
            aria-label="Search results"
            aria-busy={loading}
            className="max-h-[min(60vh,28rem)] overflow-y-auto overscroll-contain p-1"
          >
            {!loading && !search.isError ? searchCategories.map((category) => {
              const matches = results.filter((result) => result.category === category.key)
              if (!matches.length) return null
              return (
                <div key={category.key} role="group" aria-labelledby={`${id}-${category.key}`}>
                  <p id={`${id}-${category.key}`} className="px-3 pb-1 pt-3 text-xs font-medium text-text-secondary">{category.label}</p>
                  {matches.map((result) => {
                    const index = results.indexOf(result)
                    return (
                      <Link
                        key={`${result.category}-${result.id}`}
                        id={`${id}-option-${index}`}
                        role="option"
                        aria-selected={index === selectedIndex}
                        tabIndex={-1}
                        to={result.href}
                        onMouseMove={() => setActiveIndex(index)}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={clearSearch}
                        className={cn('block rounded-md px-3 py-2.5 text-sm text-text-primary hover:bg-surface focus-visible:outline-2 focus-visible:outline-brand-600', index === selectedIndex && 'bg-surface')}
                      >
                        <span className="flex items-start justify-between gap-3">
                          <span className="min-w-0 truncate font-medium">{result.title}</span>
                          {result.status ? <span className="shrink-0 text-xs text-text-secondary">{result.status.replaceAll('_', ' ')}</span> : null}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-text-secondary">{result.subtitle}</span>
                      </Link>
                    )
                  })}
                </div>
              )
            }) : null}
          </div>
          {loading ? <p className="px-4 py-3 text-sm text-text-secondary">Searching...</p>
            : search.isError ? (
              <div className="space-y-2 px-4 py-3">
                <p className="text-sm text-text-secondary">{getErrorMessage(search.error, { context: 'load' })}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => void search.refetch()}>Retry search</Button>
              </div>
            ) : results.length === 0 ? <p className="px-4 py-3 text-sm text-text-secondary">No results found. Try a name, SKU, or reference.</p> : (
              <p className="border-t border-border px-4 py-2 text-xs text-text-secondary">Up to 5 matches per category. Keep typing to narrow your search.</p>
            )}
        </div>
      ) : null}
    </div>
  )
}
