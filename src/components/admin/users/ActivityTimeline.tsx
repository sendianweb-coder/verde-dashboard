import { ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, ChevronUp, CircleX, RefreshCw } from 'lucide-react'
import { useState, type RefObject } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  ACTIVITY_CATEGORY_ICONS,
  ACTIVITY_CATEGORY_TINTS,
  ACTIVITY_PAGE_SIZES,
  formatActivityTime,
  formatActivityTimestamp,
  isCodeReference,
  recordHref,
  statusBadgeClasses,
  type ActivityFilterState,
} from '@/lib/userActivity/activity'
import { cn } from '@/lib/utils'
import type { PaginationMeta } from '@/types/common'
import type { ProjectOption } from '@/types/project'
import type { UserActivityEvent, UserActivityGroup, UserActivityReference, UserActivityStatus } from '@/types/userActivity'

import { ActivityToolbar } from './ActivityToolbar'

interface ActivityTimelineProps {
  events: UserActivityEvent[]
  groups: UserActivityGroup[]
  pagination: PaginationMeta
  filters: ActivityFilterState
  isLoading: boolean
  isFetching: boolean
  hasError: boolean
  errorMessage: string
  hasActiveFilters: boolean
  projects: ProjectOption[]
  projectsError: boolean
  onFilterChange: (next: Partial<ActivityFilterState>) => void
  onClearFilters: () => void
  onRetry: () => void
  onPageChange: (page: number) => void
  onPageSizeChange: (limit: number) => void
  headingRef: RefObject<HTMLHeadingElement | null>
}

const groupHeadingId = (key: string) => `activity-group-${key.replace(/[^a-zA-Z0-9_-]/g, '-')}`

function ReferenceText({ reference }: { reference: UserActivityReference }) {
  return (
    <span className={cn('text-text-primary', isCodeReference(reference.kind) && 'font-mono text-xs')}>
      {reference.reference}
    </span>
  )
}

function RecordReferenceLink({ reference }: { reference: UserActivityReference }) {
  const href = reference.exists ? recordHref(reference) : null
  if (href) {
    return (
      <Link
        to={href}
        className="rounded-sm text-brand-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
      >
        <ReferenceText reference={reference} />
      </Link>
    )
  }

  return (
    <span title={reference.exists ? undefined : 'This record no longer exists'} className="text-text-primary">
      <ReferenceText reference={reference} />
    </span>
  )
}

function StatusPill({ status }: { status: UserActivityStatus }) {
  const label = status.to ?? status.from
  if (!label) {
    return null
  }

  return (
    <span className={cn('inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium', statusBadgeClasses(status))}>
      {label}
    </span>
  )
}

function DetailPanel({ event, panelId }: { event: UserActivityEvent; panelId: string }) {
  return (
    <div
      id={panelId}
      role="region"
      aria-label={`${event.actionLabel} details`}
      className="border-t border-border bg-surface px-4 py-3 text-[13px]"
    >
      <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-[160px_minmax(0,1fr)]">
        {event.status ? (
          <>
            <dt className="text-text-secondary">Status</dt>
            <dd className="text-text-primary">
              {event.status.from ? `${event.status.from} → ${event.status.to ?? 'not recorded'}` : event.status.to}
            </dd>
          </>
        ) : null}

        {event.detail?.fields.map((field) => (
          <div key={`${field.label}-${field.value}`} className="contents">
            <dt className="text-text-secondary">{field.label}</dt>
            <dd className="min-w-0 break-words text-text-primary">{field.value}</dd>
          </div>
        ))}

        {event.record ? (
          <>
            <dt className="text-text-secondary">Record reference</dt>
            <dd className="min-w-0">
              <RecordReferenceLink reference={event.record} />
              {!event.record.exists ? <span className="ml-2 text-xs text-pending-text">Record not found</span> : null}
            </dd>
          </>
        ) : null}

        {event.detail?.references.map((reference) => (
          <div key={`${reference.kind}-${reference.reference}`} className="contents">
            <dt className="text-text-secondary">Related {reference.kind === 'journal' ? 'journal entry' : 'invoice'}</dt>
            <dd className="min-w-0">
              <RecordReferenceLink reference={reference} />
              {!reference.exists ? <span className="ml-2 text-xs text-pending-text">Record not found</span> : null}
            </dd>
          </div>
        ))}

        <dt className="text-text-secondary">Recorded</dt>
        <dd className="tabular-nums text-text-primary">{formatActivityTimestamp(event)} (Qatar)</dd>

        <dt className="text-text-secondary">Event ID</dt>
        <dd className="break-all font-mono text-xs text-text-secondary">{event.id}</dd>
      </dl>
    </div>
  )
}

function ActivityRow({ event, showDate }: { event: UserActivityEvent; showDate: boolean }) {
  const [isExpanded, setIsExpanded] = useState(false)
  const isRejected = event.status?.to === 'Rejected'
  const Icon = isRejected ? CircleX : ACTIVITY_CATEGORY_ICONS[event.category]
  const iconTint = isRejected ? 'border-transparent bg-rejected-bg text-rejected-text' : ACTIVITY_CATEGORY_TINTS[event.category]
  const hasDetail = Boolean(event.status || event.detail)
  const panelId = `activity-detail-${event.id}`
  const timestamp = showDate ? formatActivityTimestamp(event) : formatActivityTime(event.occurredAt)
  const projectLabel = event.project ? event.project.name : event.projectStatus === 'none' ? 'No project' : 'Project not recorded'

  return (
    <li>
      <div className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-start gap-3 px-4 py-3 transition-colors duration-fast hover:bg-surface/70 motion-reduce:transition-none">
        <span
          aria-hidden
          className={cn('mt-0.5 flex size-7 items-center justify-center rounded-lg border', iconTint)}
        >
          <Icon className="size-[15px]" />
        </span>

        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-text-primary" title={`${event.actionLabel}${event.record ? ` ${event.record.reference}` : ''}`}>
            {event.actionLabel}
            {event.record ? (
              <>
                {' '}
                <RecordReferenceLink reference={event.record} />
              </>
            ) : null}
          </p>

          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-secondary">
            {event.project ? (
              <Link
                to={`/admin/projects/${event.project.id}`}
                className="max-w-[220px] truncate rounded-sm underline-offset-2 hover:text-text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
                title={event.project.name}
              >
                {event.project.name}
              </Link>
            ) : (
              <span>{projectLabel}</span>
            )}
            <span aria-hidden>·</span>
            <span className="rounded-md border border-border bg-surface px-1.5 py-0.5 text-[11px] font-medium text-text-secondary">
              {event.categoryLabel}
            </span>
            {event.record && !event.record.exists ? (
              <span className="text-[11px] font-medium text-pending-text">Record not found</span>
            ) : null}
            <span className="tabular-nums sm:hidden">{timestamp}</span>
            {event.status ? (
              <span className="sm:hidden">
                <StatusPill status={event.status} />
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex items-start gap-2">
          <div className="hidden text-right sm:block">
            <p className="text-xs tabular-nums text-text-secondary">{timestamp}</p>
            {event.status ? (
              <div className="mt-1 flex justify-end">
                <StatusPill status={event.status} />
              </div>
            ) : null}
          </div>

          {hasDetail ? (
            <button
              type="button"
              aria-expanded={isExpanded}
              aria-controls={panelId}
              aria-label={isExpanded ? `Hide details for ${event.actionLabel}` : `Show details for ${event.actionLabel}`}
              onClick={() => setIsExpanded((current) => !current)}
              className="flex size-7 items-center justify-center rounded-md text-text-secondary transition-colors duration-fast hover:bg-surface hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 motion-reduce:transition-none"
            >
              {isExpanded ? <ChevronUp className="size-4" aria-hidden /> : <ChevronDown className="size-4" aria-hidden />}
            </button>
          ) : (
            <span className="size-7" aria-hidden />
          )}
        </div>
      </div>

      {isExpanded && hasDetail ? <DetailPanel event={event} panelId={panelId} /> : null}
    </li>
  )
}

function TimelineSkeleton() {
  return (
    <div className="space-y-3 px-4 py-4" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading recorded activity</span>
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="flex items-start gap-3">
          <div className="size-7 shrink-0 rounded-lg bg-surface motion-safe:animate-pulse" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-3.5 w-2/3 rounded bg-surface motion-safe:animate-pulse" />
            <div className="h-3 w-1/3 rounded bg-surface motion-safe:animate-pulse" />
          </div>
          <div className="h-3 w-20 shrink-0 rounded bg-surface motion-safe:animate-pulse" />
        </div>
      ))}
    </div>
  )
}

function GroupHeader({ group }: { group: UserActivityGroup }) {
  return (
    <div className="border-t border-border bg-surface px-4 py-2 first:border-t-0">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 id={groupHeadingId(group.key)} className="text-[13px] font-semibold text-text-primary">
          {group.label}
        </h3>
        <span className="text-xs tabular-nums text-text-secondary">
          {group.count} {group.count === 1 ? 'event' : 'events'}
        </span>
      </div>
      {group.continuesBefore || group.continuesAfter ? (
        <p className="mt-0.5 text-[11px] text-text-secondary">
          {group.continuesBefore ? 'Continued from the previous page' : null}
          {group.continuesBefore && group.continuesAfter ? ' · ' : null}
          {group.continuesAfter ? 'Continues on the next page' : null}
        </p>
      ) : null}
    </div>
  )
}

export function ActivityTimeline({
  events,
  groups,
  pagination,
  filters,
  isLoading,
  isFetching,
  hasError,
  errorMessage,
  hasActiveFilters,
  projects,
  projectsError,
  onFilterChange,
  onClearFilters,
  onRetry,
  onPageChange,
  onPageSizeChange,
  headingRef,
}: ActivityTimelineProps) {
  const total = pagination.total
  const totalPages = Math.max(1, pagination.totalPages)
  const isPastLastPage = pagination.page > totalPages
  const from = total === 0 || isPastLastPage ? 0 : (pagination.page - 1) * pagination.limit + 1
  const to = isPastLastPage ? 0 : Math.min(pagination.page * pagination.limit, total)
  const showEmpty = !isLoading && !hasError && events.length === 0 && total === 0
  const isOutOfRange = !isLoading && !hasError && events.length === 0 && total > 0

  return (
    <section aria-labelledby="recorded-activity-heading" className="space-y-2">
      <div>
        <h2
          id="recorded-activity-heading"
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-semibold text-text-primary focus:outline-none"
        >
          Recorded activity
        </h2>
        <p className="mt-1 max-w-[72ch] text-[13px] text-text-secondary">
          Only actions Verde audits appear here. Views, exports and some profile and project changes are not recorded, so
          this is not a complete history.
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-surface-raised">
        <ActivityToolbar
          filters={filters}
          onChange={onFilterChange}
          onClear={onClearFilters}
          projects={projects}
          projectsError={projectsError}
        />

        <div className="flex min-h-9 items-center justify-between gap-2 px-4 py-1.5 text-xs text-text-secondary">
          <p className="tabular-nums">
            {isLoading ? 'Loading recorded activity…' : `${total} ${total === 1 ? 'recorded event' : 'recorded events'}`}
          </p>
          {isFetching && !isLoading ? (
            <span className="flex items-center gap-1.5" role="status" aria-label="Refreshing recorded activity">
              <span className="inline-block size-3.5 animate-spin rounded-full border-2 border-border border-t-brand-600 motion-reduce:animate-none" />
              <span className="sr-only">Refreshing</span>
            </span>
          ) : null}
        </div>

        <p className="sr-only" aria-live="polite">
          {isLoading ? '' : `Page ${pagination.page} of ${totalPages}, ${total} recorded events`}
        </p>

        {isLoading ? (
          <TimelineSkeleton />
        ) : hasError ? (
          <div className="border-t border-border px-4 py-10 text-center">
            <h3 className="text-base font-semibold text-text-primary">Unable to load recorded activity</h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-text-secondary">{errorMessage}</p>
            <Button type="button" variant="secondary" className="mt-4 gap-1.5" onClick={onRetry}>
              <RefreshCw className="size-4" aria-hidden />
              Retry
            </Button>
          </div>
        ) : isOutOfRange ? (
          <div className="border-t border-border px-4 py-12 text-center">
            <h3 className="text-base font-semibold text-text-primary">No events on this page</h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-text-secondary">
              This page is past the end of the current results. Return to the first page to continue.
            </p>
            <Button type="button" variant="secondary" className="mt-4" onClick={() => onPageChange(1)}>
              Go to page 1
            </Button>
          </div>
        ) : showEmpty ? (
          <div className="border-t border-border px-4 py-12 text-center">
            <h3 className="text-base font-semibold text-text-primary">
              {hasActiveFilters ? 'No recorded activity matches these filters' : 'No recorded activity for this user'}
            </h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-text-secondary">
              {hasActiveFilters
                ? 'Try a wider date range, another project, or a different category.'
                : 'Only actions Verde audits appear here; views, exports and some profile changes are not recorded.'}
            </p>
            {hasActiveFilters ? (
              <Button type="button" variant="secondary" className="mt-4" onClick={onClearFilters}>
                Clear filters
              </Button>
            ) : null}
          </div>
        ) : (
          <div aria-busy={isFetching} className={cn('border-t border-border', isFetching && 'opacity-60')}>
            {groups.map((group) => {
              const groupEvents = events.filter((event) => event.groupKey === group.key)
              return (
                <section key={group.key} aria-labelledby={groupHeadingId(group.key)}>
                  <GroupHeader group={group} />
                  <ol className="divide-y divide-border border-t border-border">
                    {groupEvents.map((event) => (
                      <ActivityRow key={event.id} event={event} showDate={filters.group !== 'date'} />
                    ))}
                  </ol>
                </section>
              )
            })}
          </div>
        )}

        {!isLoading && !hasError && total > 0 ? (
          <div className="flex flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3 text-sm text-text-secondary">
              <span className="tabular-nums">
                {isPastLastPage
                  ? `${total} recorded ${total === 1 ? 'event' : 'events'}`
                  : `Showing ${from} to ${to} of ${total} recorded events`}
              </span>
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline">Rows per page</span>
                <Select value={String(pagination.limit)} onValueChange={(value) => onPageSizeChange(Number(value))}>
                  <SelectTrigger className="h-8 w-[72px] rounded-md shadow-none" aria-label="Events per page">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ACTIVITY_PAGE_SIZES.map((size) => (
                      <SelectItem key={size} value={String(size)}>
                        {size}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center justify-center gap-1 sm:justify-end">
              <Button
                type="button"
                variant="secondary"
                size="icon"
                className="hidden size-8 shadow-none sm:inline-flex"
                onClick={() => onPageChange(1)}
                disabled={pagination.page <= 1 || isFetching}
                aria-label="Go to first page"
              >
                <ChevronsLeft className="size-4" aria-hidden />
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                className="size-8 shadow-none"
                onClick={() => onPageChange(pagination.page - 1)}
                disabled={pagination.page <= 1 || isFetching}
                aria-label="Go to previous page"
              >
                <ChevronLeft className="size-4" aria-hidden />
              </Button>
              <span className="px-2 text-sm tabular-nums text-text-primary">
                Page {pagination.page} of {totalPages}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                className="size-8 shadow-none"
                onClick={() => onPageChange(pagination.page + 1)}
                disabled={pagination.page >= totalPages || isFetching}
                aria-label="Go to next page"
              >
                <ChevronRight className="size-4" aria-hidden />
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                className="hidden size-8 shadow-none sm:inline-flex"
                onClick={() => onPageChange(totalPages)}
                disabled={pagination.page >= totalPages || isFetching}
                aria-label="Go to last page"
              >
                <ChevronsRight className="size-4" aria-hidden />
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  )
}
