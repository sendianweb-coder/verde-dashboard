import { ArrowLeft, Pencil } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { ActivityTimeline } from '@/components/admin/users/ActivityTimeline'
import { EditUserProfileDialog } from '@/components/admin/users/EditUserProfileDialog'
import { EmptyState } from '@/components/shared/EmptyState'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { useProjects } from '@/hooks/useProjects'
import { useUserActivity } from '@/hooks/useUsers'
import { getErrorMessage } from '@/lib/errors'
import { isSuperAdmin } from '@/lib/roles'
import { useAuthStore } from '@/store/authStore'
import {
  buildActivityQueryParams,
  DEFAULT_ACTIVITY_FILTERS,
  formatProfileDate,
  getErrorStatus,
  hasActiveActivityFilters,
  readActivityFilters,
  writeActivityFilters,
  type ActivityFilterState,
} from '@/lib/userActivity/activity'
import { cn } from '@/lib/utils'
import type { User } from '@/types/user'

const roleLabels: Record<User['role'], string> = {
  SUPER_ADMIN: 'Super admin',
  ADMIN: 'Admin',
  STORE_KEEPER: 'Store keeper',
  EMPLOYEE: 'Employee',
  ACCOUNTANT: 'Accountant',
}

const roleStyles: Record<User['role'], string> = {
  SUPER_ADMIN: 'bg-brand-100 text-brand-700',
  ADMIN: 'bg-approved-bg text-approved-text',
  STORE_KEEPER: 'bg-picked-up-bg text-picked-up-text',
  EMPLOYEE: 'bg-surface text-text-secondary',
  ACCOUNTANT: 'bg-processing-bg text-processing-text',
}

function getUserInitials(name: string) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return initials || 'U'
}

function BackToUsers() {
  return (
    <Link
      to="/admin/users"
      className="inline-flex w-fit items-center gap-1.5 rounded-md text-sm text-text-secondary transition-colors duration-fast hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 motion-reduce:transition-none"
    >
      <ArrowLeft className="size-4" aria-hidden />
      Users
    </Link>
  )
}

function UserDetailSkeleton() {
  return (
    <section className="mx-auto max-w-[1120px] space-y-6" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading user</span>
      <div className="h-5 w-20 rounded bg-surface motion-safe:animate-pulse" />
      <div className="rounded-xl border border-border bg-surface-raised p-5">
        <div className="flex items-start gap-3">
          <div className="size-10 shrink-0 rounded-full bg-surface motion-safe:animate-pulse" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-5 w-48 rounded bg-surface motion-safe:animate-pulse" />
            <div className="h-3.5 w-56 rounded bg-surface motion-safe:animate-pulse" />
            <div className="h-3 w-72 rounded bg-surface motion-safe:animate-pulse" />
          </div>
        </div>
      </div>
      <div className="space-y-2">
        <div className="h-5 w-44 rounded bg-surface motion-safe:animate-pulse" />
        <div className="h-3.5 w-full max-w-xl rounded bg-surface motion-safe:animate-pulse" />
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-surface-raised">
        <div className="h-14 border-b border-border" />
        <div className="space-y-4 px-4 py-4">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="flex items-start gap-3">
              <div className="size-7 shrink-0 rounded-lg bg-surface motion-safe:animate-pulse" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-3.5 w-2/3 rounded bg-surface motion-safe:animate-pulse" />
                <div className="h-3 w-1/3 rounded bg-surface motion-safe:animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export function AdminUserDetailPage() {
  const { id = '' } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const filters = useMemo(() => readActivityFilters(searchParams), [searchParams])
  const activityQuery = useUserActivity(id, buildActivityQueryParams(filters))
  const projectsQuery = useProjects()
  const headingRef = useRef<HTMLHeadingElement | null>(null)
  const previousPageRef = useRef(filters.page)
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false)
  const actorRole = useAuthStore((state) => state.user?.role)

  useEffect(() => {
    if (previousPageRef.current === filters.page) {
      return
    }
    previousPageRef.current = filters.page
    headingRef.current?.focus()
  }, [filters.page])

  const applyFilters = (next: Partial<ActivityFilterState>) => {
    // Grouping keeps the current page; every filter change returns to page 1.
    const isGroupOnly = Object.keys(next).length === 1 && next.group !== undefined
    const merged = { ...filters, ...next, page: isGroupOnly ? filters.page : 1 }
    setSearchParams(writeActivityFilters(merged), { replace: true })
  }

  const changePage = (page: number) => {
    setSearchParams(writeActivityFilters({ ...filters, page }), { replace: true })
  }

  const changePageSize = (limit: number) => {
    setSearchParams(writeActivityFilters({ ...filters, limit, page: 1 }), { replace: true })
  }

  const clearFilters = () => {
    setSearchParams(
      writeActivityFilters({ ...DEFAULT_ACTIVITY_FILTERS, group: filters.group, limit: filters.limit }),
      { replace: true },
    )
  }

  if (activityQuery.isLoading) {
    return <UserDetailSkeleton />
  }

  if (!activityQuery.data) {
    const errorStatus = getErrorStatus(activityQuery.error)
    const title =
      errorStatus === 404
        ? 'User not found'
        : errorStatus === 403
          ? "You don't have access to this user"
          : 'Unable to load user'
    const description =
      errorStatus === 404
        ? 'This account may have been removed. Return to the users list to pick another account.'
        : errorStatus === 403
          ? 'This page is admin-only and your session is not allowed to view this account. If your role changed, sign in again.'
          : getErrorMessage(activityQuery.error, { context: 'load' })

    return (
      <section className="mx-auto max-w-[1120px] space-y-6">
        <BackToUsers />
        <div className="rounded-xl border border-border bg-surface-raised">
          <EmptyState title={title} description={description} />
          <div className="flex flex-wrap justify-center gap-2 px-4 pb-12">
            {errorStatus !== 404 && errorStatus !== 403 ? (
              <Button type="button" variant="secondary" onClick={() => void activityQuery.refetch()}>
                Retry
              </Button>
            ) : null}
            <Button type="button" variant="secondary" asChild>
              <Link to="/admin/users">Back to users</Link>
            </Button>
          </div>
        </div>
      </section>
    )
  }

  const { profile, events, groups, pagination } = activityQuery.data
  const canEditProfile = isSuperAdmin(actorRole) || profile.role !== 'SUPER_ADMIN'

  return (
    <section className="mx-auto max-w-[1120px] space-y-6">
      <BackToUsers />

      <header className="rounded-xl border border-border bg-surface-raised p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <Avatar className="size-10">
              <AvatarFallback className="bg-brand-50 text-[13px] font-semibold text-brand-700">
                {getUserInitials(profile.name)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold text-text-primary">{profile.name}</h1>
              <p className="mt-0.5 truncate text-sm text-text-secondary">{profile.email}</p>
              <p className="mt-1 text-[13px] text-text-secondary">
                Joined {formatProfileDate(profile.createdAt)} · Last updated {formatProfileDate(profile.updatedAt)}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className={cn('inline-flex rounded-md px-2 py-0.5 text-xs font-medium', roleStyles[profile.role])}>
                  {roleLabels[profile.role]}
                </span>
                {profile.isActive ? (
                  <span className="inline-flex items-center gap-1 rounded-md border border-brand-100 bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">
                    <span className="size-1.5 rounded-full bg-brand-600" aria-hidden />
                    Active
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-0.5 text-xs font-medium text-text-secondary">
                    <span className="size-1.5 rounded-full bg-text-muted" aria-hidden />
                    Inactive
                  </span>
                )}
              </div>
            </div>
          </div>

          <Button
            type="button"
            variant="secondary"
            onClick={() => setIsEditProfileOpen(true)}
            disabled={!canEditProfile}
            className="w-full gap-1.5 sm:w-auto"
          >
            <Pencil className="size-4" aria-hidden />
            Edit profile
          </Button>
        </div>
      </header>

      <ActivityTimeline
        events={events}
        groups={groups}
        pagination={pagination}
        filters={filters}
        isLoading={activityQuery.isLoading}
        isFetching={activityQuery.isFetching}
        hasError={activityQuery.isError}
        errorMessage={getErrorMessage(activityQuery.error, { context: 'load' })}
        hasActiveFilters={hasActiveActivityFilters(filters)}
        projects={projectsQuery.data ?? []}
        projectsError={projectsQuery.isError}
        onFilterChange={applyFilters}
        onClearFilters={clearFilters}
        onRetry={() => void activityQuery.refetch()}
        onPageChange={changePage}
        onPageSizeChange={changePageSize}
        headingRef={headingRef}
      />

      {canEditProfile ? <EditUserProfileDialog open={isEditProfileOpen} onOpenChange={setIsEditProfileOpen} profile={profile} refreshProfile={async () => { const result = await activityQuery.refetch(); return result.isError ? undefined : result.data?.profile }} /> : null}
    </section>
  )
}
