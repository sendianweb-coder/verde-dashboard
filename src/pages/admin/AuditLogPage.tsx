import {
  Activity,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ChevronUp,
  Layers3,
  RefreshCw,
  ShieldAlert,
  UserRound,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { PageHeader } from '@/components/layout/PageHeader'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useAuditLog } from '@/hooks/useAuditLog'
import { useUsers } from '@/hooks/useUsers'
import { getErrorMessage } from '@/lib/errors'
import {
  AUDIT_PAGE_SIZES,
  buildAuditLogParams,
  formatAuditAction,
  formatAuditEntity,
  formatAuditOutcome,
  formatAuditSource,
  formatAuditTime,
  formatAuditTimestamp,
  getSafeAuditDetails,
  getSystemActorLabel,
  groupAuditEntries,
  readAuditFilters,
  writeAuditFilters,
  type AuditLogFilters,
  type AuditOutcome,
  type AuditView,
} from '@/lib/auditLog'
import { isSuperAdmin } from '@/lib/roles'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import type { AuditLogEntry } from '@/types/audit'
import type { User } from '@/types/user'

const EMPTY_AUDIT_ENTRIES: AuditLogEntry[] = []

function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'U'
}

function ActorIdentity({
  entry,
  user,
  usersLoading,
  usersError,
}: {
  entry: AuditLogEntry
  user?: User
  usersLoading: boolean
  usersError: boolean
}) {
  const systemLabel = getSystemActorLabel(entry.actorId)
  const label = user?.name ?? systemLabel ?? (usersLoading ? 'Looking up actor…' : usersError ? 'Actor unavailable' : 'Unlinked actor')
  const initials = user ? getInitials(user.name) : systemLabel ? 'SY' : '?'

  return (
    <div className="flex min-w-0 items-center gap-2 text-xs text-text-secondary">
      <Avatar className="size-6 shrink-0">
        <AvatarFallback className="bg-surface text-xs font-medium text-text-secondary">{initials}</AvatarFallback>
      </Avatar>
      {user ? (
        <Link
          to={`/admin/users/${encodeURIComponent(user.id)}`}
          className="min-w-0 truncate rounded-sm font-medium text-text-primary underline-offset-2 hover:text-brand-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
          title={`View ${user.name}'s profile and activity`}
        >
          {label}
        </Link>
      ) : (
        <span className="min-w-0 truncate" title={entry.actorId}>
          {label}
          {entry.actorId ? <span className="ml-1 font-mono text-xs text-text-muted">({entry.actorId})</span> : null}
        </span>
      )}
    </div>
  )
}

function AuditDetailPanel({ entry, details, panelId }: {
  entry: AuditLogEntry
  details: Array<{ label: string; value: string }>
  panelId: string
}) {
  return (
    <div
      id={panelId}
      role="region"
      aria-label={`${formatAuditAction(entry.action)} details`}
      className="border-t border-border bg-surface px-4 py-3 text-sm"
    >
      <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-[160px_minmax(0,1fr)]">
        <dt className="text-text-secondary">Recorded action</dt>
        <dd className="break-words font-mono text-xs text-text-primary">{entry.action || 'Not recorded'}</dd>
        <dt className="text-text-secondary">Record type</dt>
        <dd className="break-words text-text-primary">{entry.entity || 'Not recorded'}</dd>
        {formatAuditOutcome(entry.outcome) ? (
          <div className="contents">
            <dt className="text-text-secondary">Outcome</dt>
            <dd className="text-text-primary">{formatAuditOutcome(entry.outcome)}</dd>
          </div>
        ) : null}
        {formatAuditSource(entry.source) ? (
          <div className="contents">
            <dt className="text-text-secondary">Recorded in</dt>
            <dd className="text-text-primary">{formatAuditSource(entry.source)}</dd>
          </div>
        ) : null}
        <dt className="text-text-secondary">Record reference</dt>
        <dd className="break-all font-mono text-xs text-text-primary">{entry.entityId || 'Not recorded'}</dd>
        {details.map((detail) => (
          <div key={detail.label} className="contents">
            <dt className="text-text-secondary">{detail.label}</dt>
            <dd className="break-words text-text-primary">{detail.value}</dd>
          </div>
        ))}
        <dt className="text-text-secondary">Audit entry ID</dt>
        <dd className="break-all font-mono text-xs text-text-secondary">{entry.id}</dd>
        <dt className="text-text-secondary">Recorded</dt>
        <dd className="tabular-nums text-text-primary">{formatAuditTimestamp(entry.createdAt)}</dd>
      </dl>
      <p className="mt-3 text-xs text-text-muted">Only reviewed status, account and settings fields are shown; other metadata is hidden.</p>
    </div>
  )
}

function AuditEntryRow({
  entry,
  user,
  usersLoading,
  usersError,
}: {
  entry: AuditLogEntry
  user?: User
  usersLoading: boolean
  usersError: boolean
}) {
  const [isExpanded, setIsExpanded] = useState(false)
  const details = getSafeAuditDetails(entry.metadata)
  const panelId = `audit-details-${entry.id.replace(/[^a-zA-Z0-9_-]/g, '-')}`

  return (
    <li>
      <article>
        <div className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-start gap-3 px-4 py-3 transition-colors duration-fast hover:bg-surface/70 motion-reduce:transition-none">
          <span aria-hidden className="mt-0.5 flex size-7 items-center justify-center rounded-lg border border-border bg-surface text-text-secondary">
            {entry.outcome === 'FAILURE' ? <ShieldAlert className="size-[15px]" /> : <Activity className="size-[15px]" />}
          </span>

          <div className="min-w-0">
            <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-sm font-medium text-text-primary">
              <span>{formatAuditAction(entry.action)}</span>
              <span className="font-normal text-text-secondary">{formatAuditEntity(entry.entity)}</span>
              {entry.outcome ? (
                <span
                  className={cn(
                    'rounded px-1.5 py-0.5 text-xs font-medium',
                    entry.outcome === 'FAILURE' ? 'bg-rejected-bg text-rejected-text' : 'bg-approved-bg text-approved-text',
                  )}
                >
                  {formatAuditOutcome(entry.outcome)}
                </span>
              ) : null}
              {entry.entityId ? (
                <code className="max-w-full break-all rounded bg-surface px-1.5 py-0.5 text-xs font-normal text-text-secondary" title={entry.entityId}>
                  {entry.entityId}
                </code>
              ) : null}
            </p>
            <div className="mt-1.5 min-w-0">
              <ActorIdentity entry={entry} user={user} usersLoading={usersLoading} usersError={usersError} />
            </div>
          </div>

          <div className="flex items-start gap-2">
            <time
              dateTime={entry.createdAt}
              aria-label={formatAuditTimestamp(entry.createdAt)}
              title={formatAuditTimestamp(entry.createdAt)}
              className="pt-1 text-right text-xs tabular-nums text-text-secondary"
            >
              {formatAuditTime(entry.createdAt)}
            </time>
            {details.length > 0 ? (
              <button
                type="button"
                aria-expanded={isExpanded}
                aria-controls={panelId}
                aria-label={isExpanded ? `Hide details for ${formatAuditAction(entry.action)}` : `Show details for ${formatAuditAction(entry.action)}`}
                onClick={() => setIsExpanded((current) => !current)}
                className="flex size-7 shrink-0 items-center justify-center rounded-md text-text-secondary transition-colors duration-fast hover:bg-surface hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 motion-reduce:transition-none"
              >
                {isExpanded ? <ChevronUp className="size-4" aria-hidden /> : <ChevronDown className="size-4" aria-hidden />}
              </button>
            ) : null}
          </div>
        </div>
        {isExpanded && details.length > 0 ? <AuditDetailPanel entry={entry} details={details} panelId={panelId} /> : null}
      </article>
    </li>
  )
}

function AuditTimelineSkeleton() {
  return (
    <div className="space-y-5 border-t border-border px-4 py-4" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading audit entries</span>
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="flex items-start gap-3">
          <div className="size-7 shrink-0 rounded-lg bg-surface motion-safe:animate-pulse" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-3.5 w-2/3 rounded bg-surface motion-safe:animate-pulse" />
            <div className="h-3 w-1/3 rounded bg-surface motion-safe:animate-pulse" />
          </div>
          <div className="h-3 w-12 shrink-0 rounded bg-surface motion-safe:animate-pulse" />
        </div>
      ))}
    </div>
  )
}

function AuditPagination({
  page,
  limit,
  total,
  totalPages,
  isFetching,
  onPageChange,
  onPageSizeChange,
}: {
  page: number
  limit: number
  total: number
  totalPages: number
  isFetching: boolean
  onPageChange: (page: number) => void
  onPageSizeChange: (limit: number) => void
}) {
  const isPastLastPage = page > totalPages
  const from = total === 0 || isPastLastPage ? 0 : (page - 1) * limit + 1
  const to = isPastLastPage ? 0 : Math.min(page * limit, total)

  return (
    <div className="flex flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-3 text-sm text-text-secondary">
        <span className="tabular-nums">Showing {from}–{to} of {total} {total === 1 ? 'entry' : 'entries'}</span>
        <div className="flex items-center gap-2">
          <span className="hidden sm:inline">Rows per page</span>
          <Select value={String(limit)} onValueChange={(value) => onPageSizeChange(Number(value))}>
            <SelectTrigger className="h-8 w-[72px] rounded-md shadow-none" aria-label="Audit entries per page">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {AUDIT_PAGE_SIZES.map((size) => (
                <SelectItem key={size} value={String(size)}>{size}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <nav aria-label="Audit log pages" className="flex items-center justify-center gap-1 sm:justify-end">
        <Button type="button" variant="secondary" size="icon" className="hidden size-8 shadow-none sm:inline-flex" onClick={() => onPageChange(1)} disabled={page <= 1 || isFetching} aria-label="Go to first page">
          <ChevronsLeft className="size-4" aria-hidden />
        </Button>
        <Button type="button" variant="secondary" size="icon" className="size-8 shadow-none" onClick={() => onPageChange(Math.max(1, page - 1))} disabled={page <= 1 || isFetching} aria-label="Go to previous page">
          <ChevronLeft className="size-4" aria-hidden />
        </Button>
        <span className="px-2 text-sm tabular-nums text-text-primary">Page {page} of {totalPages}</span>
        <Button type="button" variant="secondary" size="icon" className="size-8 shadow-none" onClick={() => onPageChange(page + 1)} disabled={page >= totalPages || isFetching} aria-label="Go to next page">
          <ChevronRight className="size-4" aria-hidden />
        </Button>
        <Button type="button" variant="secondary" size="icon" className="hidden size-8 shadow-none sm:inline-flex" onClick={() => onPageChange(totalPages)} disabled={page === totalPages || isFetching} aria-label="Go to last page">
          <ChevronsRight className="size-4" aria-hidden />
        </Button>
      </nav>
    </div>
  )
}

export function AdminAuditLogPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const filters = useMemo(() => readAuditFilters(searchParams), [searchParams])
  const actorRole = useAuthStore((state) => state.user?.role)
  // Security events are SUPER_ADMIN-only server-side; the tab is not offered to
  // an ordinary admin at all.
  const canSeeSecurity = isSuperAdmin(actorRole)
  const view: AuditView = canSeeSecurity ? filters.view : 'business'
  const auditLogQuery = useAuditLog(buildAuditLogParams({ ...filters, view }))
  const usersQuery = useUsers()
  const entries = auditLogQuery.data?.data ?? EMPTY_AUDIT_ENTRIES
  const pagination = auditLogQuery.data?.pagination
  const total = pagination?.total ?? 0
  const totalPages = Math.max(1, pagination?.totalPages ?? 1)
  const groups = useMemo(() => groupAuditEntries(entries), [entries])
  const usersById = useMemo(() => new Map((usersQuery.data ?? []).map((user) => [user.id, user])), [usersQuery.data])
  const hasActiveFilters =
    filters.actorId.trim() !== '' ||
    filters.module.trim() !== '' ||
    filters.action.trim() !== '' ||
    filters.outcome !== '' ||
    filters.from !== '' ||
    filters.to !== ''
  const hasInitialError = auditLogQuery.isError && !auditLogQuery.data
  const hasEmptyPage = !auditLogQuery.isLoading && !auditLogQuery.isError && total > 0 && entries.length === 0
  const isOutOfRange = hasEmptyPage && filters.page > totalPages

  const updateFilters = (next: Partial<AuditLogFilters>) => {
    setSearchParams(writeAuditFilters({ ...filters, ...next, page: 1 }), { replace: true })
  }

  const updatePage = (page: number) => {
    setSearchParams(writeAuditFilters({ ...filters, page }), { replace: true })
  }

  const updatePageSize = (limit: number) => {
    setSearchParams(writeAuditFilters({ ...filters, limit, page: 1 }), { replace: true })
  }

  const clearFilters = () => {
    setSearchParams(
      writeAuditFilters({ ...filters, actorId: '', module: '', action: '', outcome: '', from: '', to: '', page: 1 }),
      { replace: true },
    )
  }

  const viewTabs: Array<{ value: AuditView; label: string; description: string }> = [
    { value: 'business', label: 'Business activity', description: 'Changes to records across the application' },
    ...(canSeeSecurity
      ? [{ value: 'security' as AuditView, label: 'Security events', description: 'Sign-ins, denials and account changes' }]
      : []),
  ]

  return (
    <section className="mx-auto max-w-[1120px] space-y-6">
      <PageHeader
        title={view === 'security' ? 'Security events' : 'Audit Log'}
        subtitle={
          view === 'security'
            ? 'Sign-in attempts, access denials and account changes. Visible to super admins only.'
            : 'A timeline of recorded system activity, with actor and record details.'
        }
      />

      <section aria-labelledby="audit-activity-heading" className="space-y-2">
        <div>
          <h2 id="audit-activity-heading" className="text-lg font-semibold text-text-primary">
            {view === 'security' ? 'Security events' : 'Recorded activity'}
          </h2>
          <p className="mt-1 max-w-[72ch] text-sm text-text-secondary">
            Times use Qatar time. Date sections include this page only, so a day can continue on an adjacent page.
          </p>
        </div>

        {viewTabs.length > 1 ? (
          <div role="tablist" aria-label="Audit views" className="flex flex-wrap gap-1 rounded-lg border border-border bg-surface p-1">
            {viewTabs.map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={view === tab.value}
                title={tab.description}
                onClick={() => updateFilters({ view: tab.value })}
                className={cn(
                  'min-h-9 flex-1 rounded-md px-3 text-sm font-medium transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 motion-reduce:transition-none',
                  view === tab.value ? 'bg-surface-raised text-text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary',
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        ) : null}

        <div className="overflow-hidden rounded-xl border border-border bg-surface-raised">
          <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="grid min-w-0 gap-3 sm:flex-1 sm:grid-cols-2 sm:max-w-[720px]">
              <label className="min-w-0 text-xs font-medium text-text-secondary">
                Actor ID
                <span className="relative mt-1 block">
                  <UserRound className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
                  <Input
                    value={filters.actorId}
                    maxLength={120}
                    onChange={(event) => updateFilters({ actorId: event.target.value })}
                    placeholder="Filter by actor ID"
                    className="h-9 bg-surface pl-8 text-sm font-normal shadow-none"
                  />
                </span>
              </label>
              <label className="min-w-0 text-xs font-medium text-text-secondary">
                Module
                <span className="relative mt-1 block">
                  <Layers3 className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
                  <Input
                    value={filters.module}
                    maxLength={120}
                    onChange={(event) => updateFilters({ module: event.target.value })}
                    placeholder="For example InternalRequest"
                    className="h-9 bg-surface pl-8 text-sm font-normal shadow-none"
                  />
                </span>
              </label>
              <label className="min-w-0 text-xs font-medium text-text-secondary">
                Action
                <Input
                  value={filters.action}
                  maxLength={120}
                  onChange={(event) => updateFilters({ action: event.target.value })}
                  placeholder={view === 'security' ? 'For example LOGIN_FAILED' : 'For example APPROVE'}
                  className="mt-1 h-9 bg-surface text-sm font-normal shadow-none"
                />
              </label>
              <label className="min-w-0 text-xs font-medium text-text-secondary">
                Outcome
                <Select
                  value={filters.outcome === '' ? 'all' : filters.outcome}
                  onValueChange={(value) => updateFilters({ outcome: value === 'all' ? '' : (value as AuditOutcome) })}
                >
                  <SelectTrigger className="mt-1 h-9 bg-surface text-sm font-normal shadow-none" aria-label="Filter by outcome">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any outcome</SelectItem>
                    <SelectItem value="SUCCESS">Succeeded</SelectItem>
                    <SelectItem value="FAILURE">Failed</SelectItem>
                  </SelectContent>
                </Select>
              </label>
              <label className="min-w-0 text-xs font-medium text-text-secondary">
                From
                <Input
                  type="date"
                  value={filters.from}
                  max={filters.to || undefined}
                  onChange={(event) => updateFilters({ from: event.target.value })}
                  className="mt-1 h-9 bg-surface text-sm font-normal shadow-none"
                />
              </label>
              <label className="min-w-0 text-xs font-medium text-text-secondary">
                To
                <Input
                  type="date"
                  value={filters.to}
                  min={filters.from || undefined}
                  onChange={(event) => updateFilters({ to: event.target.value })}
                  className="mt-1 h-9 bg-surface text-sm font-normal shadow-none"
                />
              </label>
            </div>
            {hasActiveFilters ? (
              <Button type="button" variant="ghost" size="sm" className="h-9 w-fit" onClick={clearFilters}>Clear filters</Button>
            ) : null}
          </div>

          <div className="flex min-h-9 items-center justify-between gap-2 px-4 py-1.5 text-xs text-text-secondary">
            <p className="tabular-nums" role="status" aria-live="polite">
              {auditLogQuery.isLoading ? 'Loading audit entries…' : `${total} ${total === 1 ? 'audit entry' : 'audit entries'}`}
            </p>
            {auditLogQuery.isFetching && !auditLogQuery.isLoading ? (
              <span className="flex items-center gap-1.5" role="status" aria-label="Refreshing audit log">
                <span className="inline-block size-3.5 animate-spin rounded-full border-2 border-border border-t-brand-600 motion-reduce:animate-none" />
                <span className="sr-only">Refreshing</span>
              </span>
            ) : null}
          </div>

          {auditLogQuery.isError && auditLogQuery.data ? (
            <div className="flex flex-col gap-3 border-t border-border bg-surface px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between" role="alert">
              <p className="text-text-secondary">The latest refresh failed. The entries below may be out of date. {getErrorMessage(auditLogQuery.error, { context: 'load' })}</p>
              <Button type="button" variant="secondary" size="sm" className="w-fit gap-1.5" onClick={() => void auditLogQuery.refetch()}>
                <RefreshCw className="size-4" aria-hidden />Retry
              </Button>
            </div>
          ) : null}

          {auditLogQuery.isLoading && !auditLogQuery.data ? (
            <AuditTimelineSkeleton />
          ) : hasInitialError ? (
            <div className="border-t border-border px-4 py-10 text-center">
              <h3 className="text-base font-semibold text-text-primary">Unable to load audit log</h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-text-secondary">{getErrorMessage(auditLogQuery.error, { context: 'load' })}</p>
              <Button type="button" variant="secondary" className="mt-4 gap-1.5" onClick={() => void auditLogQuery.refetch()}>
                <RefreshCw className="size-4" aria-hidden />Retry
              </Button>
            </div>
          ) : entries.length > 0 ? (
            <div aria-busy={auditLogQuery.isFetching} className={cn('border-t border-border', auditLogQuery.isFetching && 'opacity-70')}>
              {groups.map((group, groupIndex) => (
                <section key={group.key} aria-labelledby={`audit-group-${group.key.replace(/[^a-zA-Z0-9_-]/g, '-')}`}>
                  <div className={cn('bg-surface px-4 py-2', groupIndex > 0 && 'border-t border-border')}>
                    <h3 id={`audit-group-${group.key.replace(/[^a-zA-Z0-9_-]/g, '-')}`} className="text-sm font-semibold text-text-primary">
                      {group.label}
                    </h3>
                  </div>
                  <ol className="divide-y divide-border border-t border-border">
                    {group.entries.map((entry) => (
                      <AuditEntryRow
                        key={entry.id}
                        entry={entry}
                        user={usersById.get(entry.actorId)}
                        usersLoading={usersQuery.isLoading}
                        usersError={usersQuery.isError}
                      />
                    ))}
                  </ol>
                </section>
              ))}
            </div>
          ) : hasEmptyPage ? (
            <div className="border-t border-border px-4 py-12 text-center">
              <h3 className="text-base font-semibold text-text-primary">{isOutOfRange ? 'No entries on this page' : 'No entries were returned'}</h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-text-secondary">
                {isOutOfRange ? 'This page is past the current results. Return to the first page to continue.' : 'The server reported audit entries but returned none for this page. Try the first page or refresh.'}
              </p>
              <Button type="button" variant="secondary" className="mt-4" onClick={() => updatePage(1)}>Go to page 1</Button>
            </div>
          ) : (
            <div className="border-t border-border px-4 py-12 text-center">
              <h3 className="text-base font-semibold text-text-primary">
                {hasActiveFilters ? 'No entries match these filters' : view === 'security' ? 'No security events yet' : 'No audit entries yet'}
              </h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-text-secondary">
                {hasActiveFilters
                  ? 'Try another actor, module, action or date range.'
                  : view === 'security'
                    ? 'Sign-in attempts, access denials and account changes will appear here.'
                    : 'Recorded system activity will appear here as actions take place.'}
              </p>
              {hasActiveFilters ? <Button type="button" variant="secondary" className="mt-4" onClick={clearFilters}>Clear filters</Button> : null}
            </div>
          )}

          {!auditLogQuery.isLoading && !hasInitialError && total > 0 ? (
            <AuditPagination
              page={filters.page}
              limit={filters.limit}
              total={total}
              totalPages={totalPages}
              isFetching={auditLogQuery.isFetching}
              onPageChange={updatePage}
              onPageSizeChange={updatePageSize}
            />
          ) : null}
        </div>
      </section>
    </section>
  )
}
