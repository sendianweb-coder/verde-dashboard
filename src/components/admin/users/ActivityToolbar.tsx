import { CalendarDays, Check, ChevronDown, Filter, Search, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import {
  ACTIVITY_CATEGORY_OPTIONS,
  ACTIVITY_GROUP_OPTIONS,
  activityRangeLabel,
  activityRangePresets,
  matchedRangePreset,
  projectFilterLabel,
  qatarToday,
  type ActivityFilterState,
} from '@/lib/userActivity/activity'
import { cn } from '@/lib/utils'
import type { ProjectOption } from '@/types/project'
import type { UserActivityCategoryFilter } from '@/types/userActivity'

interface ActivityToolbarProps {
  filters: ActivityFilterState
  onChange: (next: Partial<ActivityFilterState>) => void
  onClear: () => void
  projects: ProjectOption[]
  projectsError: boolean
}

interface ControlProps {
  filters: ActivityFilterState
  onChange: (next: Partial<ActivityFilterState>) => void
  projects: ProjectOption[]
  projectsError: boolean
}

type ActivitySearchDraft = { text: string; committedQuery: string }
const validateActivitySearchDraft = (value: unknown): ActivitySearchDraft | null => value && typeof value === 'object' && !Array.isArray(value) && typeof (value as ActivitySearchDraft).text === 'string' && typeof (value as ActivitySearchDraft).committedQuery === 'string' ? value as ActivitySearchDraft : null

function SearchControl({ filters, onChange }: Pick<ControlProps, 'filters' | 'onChange'>) {
  const [draft, setDraft] = usePageSessionState<ActivitySearchDraft>('user-activity-search-draft', { text: filters.q, committedQuery: filters.q }, true, validateActivitySearchDraft)

  // Re-sync the uncommitted search when the URL query changes outside this input.
  if (draft.committedQuery !== filters.q) setDraft({ text: filters.q, committedQuery: filters.q })

  const commit = () => {
    const nextQuery = draft.text.trim()
    if (nextQuery !== filters.q) {
      onChange({ q: nextQuery })
    }
  }

  return (
    <div className="relative w-full sm:min-w-[200px] sm:flex-1">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
      <Input
        aria-label="Search recorded activity"
        placeholder="Search action, reference or project"
        value={draft.text}
        onChange={(event) => setDraft((current) => ({ ...current, text: event.target.value }))}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commit()
          }
        }}
        onBlur={commit}
        className="h-9 bg-surface pl-8 text-sm shadow-none"
      />
    </div>
  )
}

function DateRangeControl({ filters, onChange }: Pick<ControlProps, 'filters' | 'onChange'>) {
  const presetId = matchedRangePreset(filters)
  const today = qatarToday()

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        value={presetId}
        onValueChange={(value) => {
          const preset = activityRangePresets().find((entry) => entry.id === value)
          if (!preset) {
            return
          }
          if (preset.id === 'custom') {
            onChange({ from: filters.from || today, to: filters.to || today })
            return
          }
          onChange({ from: preset.from, to: preset.to })
        }}
      >
        <SelectTrigger className="h-9 w-full gap-1.5 rounded-lg bg-background text-sm shadow-none sm:w-[176px]" aria-label="Filter by date range">
          <CalendarDays className="size-4 text-text-secondary" aria-hidden />
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {activityRangePresets().map((preset) => (
            <SelectItem key={preset.id} value={preset.id}>
              {preset.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {presetId === 'custom' ? (
        <div className="flex w-full flex-col gap-1.5 sm:w-auto sm:flex-row sm:items-center">
          <Input
            type="date"
            aria-label="From date"
            value={filters.from}
            max={filters.to || undefined}
            onChange={(event) => {
              const nextFrom = event.target.value
              onChange({ from: nextFrom, to: filters.to && nextFrom > filters.to ? nextFrom : filters.to })
            }}
            className="h-9 w-full bg-background text-sm shadow-none sm:w-[148px]"
          />
          <span className="hidden text-xs text-text-secondary sm:inline">to</span>
          <Input
            type="date"
            aria-label="To date"
            value={filters.to}
            min={filters.from || undefined}
            onChange={(event) => {
              const nextTo = event.target.value
              onChange({ to: nextTo, from: filters.from && nextTo < filters.from ? nextTo : filters.from })
            }}
            className="h-9 w-full bg-background text-sm shadow-none sm:w-[148px]"
          />
        </div>
      ) : null}
    </div>
  )
}

function ProjectControl({ filters, onChange, projects, projectsError }: Pick<ControlProps, 'filters' | 'onChange' | 'projects' | 'projectsError'>) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const selectedName = projects.find((project) => project.id === filters.project)?.name
  const label = projectFilterLabel(filters.project, selectedName)
  const projectsActive = filters.project !== 'all'
  const matchingProjects = query.trim()
    ? projects.filter((project) => project.name.toLowerCase().includes(query.trim().toLowerCase()))
    : projects

  const choose = (value: string) => {
    onChange({ project: value })
    setQuery('')
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          className={cn('h-9 w-full justify-between gap-1.5 px-3 text-sm font-normal shadow-none sm:w-[176px]', projectsActive && 'border-border-strong')}
          aria-label={`Filter by project: ${label}`}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            {projectsActive ? <span className="size-1.5 shrink-0 rounded-full bg-brand-600" aria-hidden /> : null}
            <span className="truncate">{label}</span>
          </span>
          <ChevronDown className="size-4 text-text-muted" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[264px] p-0" align="start">
        <Command shouldFilter={false} label="Filter by project">
          <CommandInput placeholder="Search projects" value={query} onValueChange={setQuery} aria-label="Search projects" />
          <CommandList>
            {projectsError ? (
              <p className="px-3 py-4 text-sm text-error" role="alert">
                Unable to load projects.
              </p>
            ) : (
              <>
                <CommandEmpty>No projects match this search.</CommandEmpty>
                <CommandItem value="all" onSelect={() => choose('all')}>
                  <span className="flex-1">All projects</span>
                  {filters.project === 'all' ? <Check className="size-4" aria-hidden /> : null}
                </CommandItem>
                <CommandItem value="none" onSelect={() => choose('none')}>
                  <span className="flex-1">No project</span>
                  {filters.project === 'none' ? <Check className="size-4" aria-hidden /> : null}
                </CommandItem>
                {matchingProjects.map((project) => (
                  <CommandItem key={project.id} value={project.id} onSelect={() => choose(project.id)}>
                    <span className="flex-1 truncate">{project.name}</span>
                    {filters.project === project.id ? <Check className="size-4" aria-hidden /> : null}
                  </CommandItem>
                ))}
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

function CategoryControl({ filters, onChange }: Pick<ControlProps, 'filters' | 'onChange'>) {
  return (
    <Select
      value={filters.category}
      onValueChange={(value) => onChange({ category: value as UserActivityCategoryFilter })}
    >
      <SelectTrigger
        className={cn('h-9 w-full gap-1.5 rounded-lg bg-background text-sm shadow-none sm:w-[164px]', filters.category !== 'all' && 'border-border-strong')}
        aria-label="Filter by action type"
      >
        <Filter className="size-4 text-text-secondary" aria-hidden />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {ACTIVITY_CATEGORY_OPTIONS.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function GroupControl({ filters, onChange }: Pick<ControlProps, 'filters' | 'onChange'>) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-text-secondary">Group by</span>
      <div role="group" aria-label="Group recorded activity by" className="inline-flex rounded-lg border border-border bg-surface p-0.5">
        {ACTIVITY_GROUP_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={filters.group === option.value}
            onClick={() => onChange({ group: option.value })}
            className={cn(
              'h-8 rounded-md px-2.5 text-xs font-medium transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 motion-reduce:transition-none',
              filters.group === option.value
                ? 'bg-background text-text-primary shadow-sm'
                : 'text-text-secondary hover:text-text-primary',
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function ActivityToolbar({ filters, onChange, onClear, projects, projectsError }: ActivityToolbarProps) {
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false)
  const activeFilterCount = [filters.q, filters.from || filters.to, filters.category !== 'all', filters.project !== 'all'].filter(Boolean).length

  return (
    <div className="flex flex-col gap-2 border-b border-border px-4 py-3">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="flex items-center gap-2 lg:flex-1">
          <SearchControl filters={filters} onChange={onChange} />
          <Button
            type="button"
            variant="secondary"
            className="h-9 shrink-0 gap-1.5 px-3 text-sm font-normal shadow-none sm:hidden"
            onClick={() => setIsMobileFiltersOpen(true)}
            aria-haspopup="dialog"
          >
            <SlidersHorizontal className="size-4 text-text-secondary" aria-hidden />
            Filters
            {activeFilterCount > 0 ? (
              <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-brand-600 px-1.5 text-[11px] font-semibold text-text-inverse tabular-nums">
                {activeFilterCount}
              </span>
            ) : null}
          </Button>
        </div>

        <div className="hidden flex-wrap items-center gap-2 sm:flex">
          <DateRangeControl filters={filters} onChange={onChange} />
          <ProjectControl filters={filters} onChange={onChange} projects={projects} projectsError={projectsError} />
          <CategoryControl filters={filters} onChange={onChange} />
          <GroupControl filters={filters} onChange={onChange} />
        </div>
      </div>

      {activeFilterCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
          <p className="min-w-0">
            <span className="font-medium text-text-primary">Filters:</span>{' '}
            {[
              filters.category !== 'all' ? ACTIVITY_CATEGORY_OPTIONS.find((option) => option.value === filters.category)?.label : null,
              filters.project !== 'all' ? projectFilterLabel(filters.project, projects.find((project) => project.id === filters.project)?.name) : null,
              filters.from || filters.to ? activityRangeLabel(filters) : null,
              filters.q ? `“${filters.q}”` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <button
            type="button"
            onClick={onClear}
            className="rounded-md font-medium text-text-secondary underline-offset-2 hover:text-text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
          >
            Clear filters
          </button>
        </div>
      ) : null}

      <Sheet open={isMobileFiltersOpen} onOpenChange={setIsMobileFiltersOpen}>
        <SheetContent side="right" className="flex w-[320px] flex-col gap-4 overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Filter recorded activity</SheetTitle>
            <SheetDescription>Filters apply to everything this user recorded, not just this page.</SheetDescription>
          </SheetHeader>

          <div className="grid gap-3">
            <DateRangeControl filters={filters} onChange={onChange} />
            <ProjectControl filters={filters} onChange={onChange} projects={projects} projectsError={projectsError} />
            <CategoryControl filters={filters} onChange={onChange} />
            <div className="pt-1">
              <GroupControl filters={filters} onChange={onChange} />
            </div>
          </div>

          <div className="mt-auto flex justify-between gap-2 border-t border-border pt-4">
            <Button
              type="button"
              variant="ghost"
              onClick={onClear}
              disabled={activeFilterCount === 0}
              className="text-text-secondary"
            >
              Clear filters
            </Button>
            <Button type="button" onClick={() => setIsMobileFiltersOpen(false)}>
              Done
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
