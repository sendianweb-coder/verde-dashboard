import type { ColumnDef } from '@tanstack/react-table'
import type { FormEvent } from 'react'
import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { toast } from 'sonner'
import { Eye, Filter, MoreHorizontal, Pencil, Power, Shapes, UsersRound } from 'lucide-react'

import { PageHeader } from '@/components/layout/PageHeader'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { DataTable } from '@/components/shared/DataTable'
import { DialogFormActions } from '@/components/shared/DialogFormActions'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { useCreateProject, useDeactivateProject, useProjects, useUpdateProject } from '@/hooks/useProjects'
import { useAssignableProjectUsers } from '@/hooks/useUsers'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { getErrorMessage } from '@/lib/errors'
import { hasAdminPowers } from '@/lib/roles'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import type { Project, ProjectUserSummary } from '@/types/project'
import type { AssignableUserOption } from '@/types/user'

type ProjectStatusFilter = 'all' | 'active' | 'inactive'
type ProjectDateFilter = 'all' | 'today' | 'last7days' | 'last30days'

const projectStatusFilterLabels: Record<ProjectStatusFilter, string> = {
  all: 'All Status',
  active: 'Active',
  inactive: 'Inactive',
}

const projectDateFilterLabels: Record<ProjectDateFilter, string> = {
  all: 'Created Date',
  today: 'Today',
  last7days: 'Last 7 days',
  last30days: 'Last 30 days',
}

const projectDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})
const EMPTY_ASSIGNABLE_USERS: AssignableUserOption[] = []
type ProjectDraft = { name: string; description: string; client: string; location: string; projectType: string; assignedUserIds: string[] }
type ProjectEditDraft = ProjectDraft & { expectedUpdatedAt: string }
const EMPTY_PROJECT_DRAFT: ProjectDraft = { name: '', description: '', client: '', location: '', projectType: '', assignedUserIds: [] }
const EMPTY_PROJECT_EDIT_DRAFT: ProjectEditDraft = { ...EMPTY_PROJECT_DRAFT, expectedUpdatedAt: '' }
const validateProjectEditDraft = (value: unknown): ProjectEditDraft | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as Partial<ProjectEditDraft>
  return ['name', 'description', 'client', 'location', 'projectType', 'expectedUpdatedAt'].every((key) => typeof candidate[key as keyof ProjectEditDraft] === 'string') && Array.isArray(candidate.assignedUserIds) && candidate.assignedUserIds.every((id) => typeof id === 'string') ? candidate as ProjectEditDraft : null
}

interface ProjectsManagementPageProps {
  projectDetailBasePath: string
}

function formatProjectDate(value: string) {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return 'Unknown'
  }

  return projectDateFormatter.format(date)
}

function optionalProjectField(value: string) {
  const trimmedValue = value.trim()
  return trimmedValue || undefined
}

function getProjectAssignmentIds(project: Project) {
  return project.assignments.map((assignment) => assignment.userId)
}

function isAssignableUserOption(user: ProjectUserSummary): user is AssignableUserOption {
  return user.role === 'EMPLOYEE' || user.role === 'STORE_KEEPER'
}

function isWithinProjectDateFilter(value: string, filter: ProjectDateFilter) {
  if (filter === 'all') {
    return true
  }

  const timestamp = new Date(value).getTime()
  if (Number.isNaN(timestamp)) {
    return false
  }

  const day = 24 * 60 * 60 * 1000
  const now = Date.now()
  const startOfToday = new Date().setHours(0, 0, 0, 0)
  const startOfTomorrow = startOfToday + day

  if (filter === 'today') {
    return timestamp >= startOfToday && timestamp < startOfTomorrow
  }

  if (filter === 'last7days') {
    return timestamp >= now - 7 * day && timestamp <= now
  }

  return timestamp >= now - 30 * day && timestamp <= now
}

function ProjectStatusBadge({ isActive }: { isActive: boolean }) {
  return isActive ? (
    <span className="inline-flex items-center gap-1 rounded-md border border-brand-100 bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">
      <span className="size-1.5 rounded-full bg-brand-600" />
      Active
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-0.5 text-xs font-medium text-text-secondary">
      <span className="size-1.5 rounded-full bg-text-muted" />
      Inactive
    </span>
  )
}

interface AssignedUsersFieldProps {
  idPrefix: string
  selectedUserIds: string[]
  initialUsers?: AssignableUserOption[]
  disabled: boolean
  onToggle: (userId: string) => void
}

function AssignedUsersField({ idPrefix, selectedUserIds, initialUsers = EMPTY_ASSIGNABLE_USERS, disabled, onToggle }: AssignedUsersFieldProps) {
  const [assignmentBrowse, setAssignmentBrowse] = usePageSessionState(`project-assignment-search:${idPrefix}`, { search: '' })
  const search = assignmentBrowse.search
  const setSearch = (value: string) => setAssignmentBrowse((current) => ({ ...current, search: value }))
  const deferredSearch = useDeferredValue(search)
  const usersQuery = useAssignableProjectUsers({ search: deferredSearch.trim() || undefined, limit: 20, offset: 0 })
  const users = usersQuery.data?.data ?? []
  const total = usersQuery.data?.pagination.total ?? 0
  const visibleUsers = Array.from(
    new Map<string, AssignableUserOption>([...initialUsers, ...users].map((user) => [user.id, user])).values(),
  )

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <label className="block text-sm font-medium text-text-primary">Assigned users</label>
        <span className="text-xs tabular-nums text-text-muted">{selectedUserIds.length} selected</span>
      </div>

      <div className="rounded-lg border border-border bg-surface p-2">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by name or email..."
          disabled={disabled}
          className="mb-2"
          aria-label="Search assignable users"
        />
        {usersQuery.isLoading ? <p className="px-2 py-3 text-sm text-text-secondary">Loading assignable users...</p> : null}
        {usersQuery.isError ? <p className="px-2 py-3 text-sm text-error">Unable to load assignable users.</p> : null}
        {!usersQuery.isLoading && !usersQuery.isError && visibleUsers.length === 0 ? (
          <p className="px-2 py-3 text-sm text-text-secondary">No active employees or store keepers found.</p>
        ) : null}
        {!usersQuery.isLoading && !usersQuery.isError && visibleUsers.length > 0 ? (
          <div className="max-h-44 space-y-1 overflow-y-auto">
            {visibleUsers.map((user) => {
              const checkboxId = `${idPrefix}-${user.id}`

              return (
                <label
                  key={user.id}
                  htmlFor={checkboxId}
                  className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-background"
                >
                  <Checkbox
                    id={checkboxId}
                    checked={selectedUserIds.includes(user.id)}
                    disabled={disabled}
                    onCheckedChange={() => onToggle(user.id)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-text-primary">{user.name}</span>
                    <span className="block truncate text-xs text-text-muted">
                      {user.role.replace('_', ' ')} / {user.email}
                    </span>
                  </span>
                </label>
              )
            })}
          </div>
        ) : null}
        {!usersQuery.isLoading && total > users.length ? (
          <p className="px-2 pt-2 text-xs text-text-muted">Showing the first 20 matches. Refine your search.</p>
        ) : null}
      </div>
    </div>
  )
}

export function ProjectsManagementPage({ projectDetailBasePath }: ProjectsManagementPageProps) {
  const location = useLocation()
  const currentUserRole = useAuthStore((state) => state.user?.role)
  const canManageProjectDetails = hasAdminPowers(currentUserRole) || currentUserRole === 'STORE_KEEPER' || currentUserRole === 'EMPLOYEE'
  const canManageAssignments = hasAdminPowers(currentUserRole)
  const projectsQuery = useProjects({ includeInactive: true })
  const [isCreateProjectOpen, setIsCreateProjectOpen] = useState(false)
  const [createDraft, setCreateDraft, clearCreateDraft] = usePageSessionState<ProjectDraft>('project-create', EMPTY_PROJECT_DRAFT)
  const newProjectName = createDraft.name
  const newProjectDescription = createDraft.description
  const newProjectClient = createDraft.client
  const newProjectLocation = createDraft.location
  const newProjectType = createDraft.projectType
  const newProjectAssignedUserIds = createDraft.assignedUserIds
  const setNewProjectName = (value: string) => setCreateDraft((current) => ({ ...current, name: value }))
  const setNewProjectDescription = (value: string) => setCreateDraft((current) => ({ ...current, description: value }))
  const setNewProjectClient = (value: string) => setCreateDraft((current) => ({ ...current, client: value }))
  const setNewProjectLocation = (value: string) => setCreateDraft((current) => ({ ...current, location: value }))
  const setNewProjectType = (value: string) => setCreateDraft((current) => ({ ...current, projectType: value }))
  const setNewProjectAssignedUserIds = (value: string[]) => setCreateDraft((current) => ({ ...current, assignedUserIds: value }))
  const [editingProjectId, setEditingProjectId, clearEditingProjectId] = usePageSessionState<string | null>('project-edit-target', null, true, (value) => value === null || typeof value === 'string' ? value : null)
  const editingProject = useMemo(() => projectsQuery.data?.find((project) => project.id === editingProjectId) ?? null, [editingProjectId, projectsQuery.data])
  const [projectPendingDeactivation, setProjectPendingDeactivation] = useState<Project | null>(null)
  const editInitial = useMemo<ProjectEditDraft>(() => editingProject ? {
    name: editingProject.name, description: editingProject.description ?? '', client: editingProject.client ?? '',
    location: editingProject.location ?? '', projectType: editingProject.projectType ?? '', assignedUserIds: getProjectAssignmentIds(editingProject), expectedUpdatedAt: editingProject.updatedAt,
  } : EMPTY_PROJECT_EDIT_DRAFT, [editingProject])
  const [editDraft, setEditDraft, clearEditDraft] = usePageSessionState<ProjectEditDraft>(`project-edit:${editingProjectId ?? 'none'}`, editInitial, true, validateProjectEditDraft)
  useEffect(() => {
    if (editingProject && !editDraft.expectedUpdatedAt) setEditDraft(editInitial)
  }, [editDraft.expectedUpdatedAt, editInitial, editingProject, setEditDraft])
  const editConflict = Boolean(editingProjectId && (!editingProject || (editDraft.expectedUpdatedAt && editDraft.expectedUpdatedAt !== editingProject.updatedAt)))
  const updatedProjectName = editDraft.name
  const updatedProjectDescription = editDraft.description
  const updatedProjectClient = editDraft.client
  const updatedProjectLocation = editDraft.location
  const updatedProjectType = editDraft.projectType
  const updatedProjectAssignedUserIds = editDraft.assignedUserIds
  const setUpdatedProjectName = (value: string) => setEditDraft((current) => ({ ...current, name: value }))
  const setUpdatedProjectDescription = (value: string) => setEditDraft((current) => ({ ...current, description: value }))
  const setUpdatedProjectClient = (value: string) => setEditDraft((current) => ({ ...current, client: value }))
  const setUpdatedProjectLocation = (value: string) => setEditDraft((current) => ({ ...current, location: value }))
  const setUpdatedProjectType = (value: string) => setEditDraft((current) => ({ ...current, projectType: value }))
  const setUpdatedProjectAssignedUserIds = (value: string[]) => setEditDraft((current) => ({ ...current, assignedUserIds: value }))
  const [filters, setFilters] = usePageSessionState('project-list-filters', { status: 'all' as ProjectStatusFilter, date: 'all' as ProjectDateFilter })
  const statusFilter = filters.status
  const dateFilter = filters.date
  const setStatusFilter = (status: ProjectStatusFilter) => setFilters((current) => ({ ...current, status }))
  const setDateFilter = (date: ProjectDateFilter) => setFilters((current) => ({ ...current, date }))

  const createProjectMutation = useCreateProject()
  const updateProjectMutation = useUpdateProject()
  const deactivateProjectMutation = useDeactivateProject()

  const filteredProjects = useMemo(() => {
    return (projectsQuery.data ?? [])
      .filter((project) => {
        if (statusFilter === 'all') {
          return true
        }

        return statusFilter === 'active' ? project.isActive : !project.isActive
      })
      .filter((project) => isWithinProjectDateFilter(project.createdAt, dateFilter))
  }, [dateFilter, projectsQuery.data, statusFilter])

  const hasActiveFilters = statusFilter !== 'all' || dateFilter !== 'all'

  const clearFilters = () => {
    setStatusFilter('all')
    setDateFilter('all')
  }

  const toggleAssignedUser = (userId: string, selectedUserIds: string[], setSelectedUserIds: (userIds: string[]) => void) => {
    setSelectedUserIds(
      selectedUserIds.includes(userId)
        ? selectedUserIds.filter((selectedUserId) => selectedUserId !== userId)
        : [...selectedUserIds, userId],
    )
  }

  const columns = useMemo<Array<ColumnDef<Project>>>(
    () => [
      {
        accessorKey: 'name',
        header: 'Project',
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-lg border border-border bg-surface text-text-muted">
              <Shapes className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-medium text-text-primary">{row.original.name}</p>
              <p className="text-xs text-text-muted">
                {[row.original.client, row.original.location, row.original.projectType].filter(Boolean).join(' / ') || 'Project record'}
              </p>
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'description',
        header: 'Description',
        cell: ({ row }) => (
          <span className={cn('text-sm', row.original.description ? 'text-text-secondary' : 'text-text-muted')}>
            {row.original.description || 'No description'}
          </span>
        ),
      },
      {
        id: 'assignments',
        header: 'Assignments',
        cell: ({ row }) => (
          <div className="flex items-center gap-2 text-sm text-text-secondary">
            <UsersRound className="size-4 text-text-muted" />
            <span className="tabular-nums">{row.original.assignments.length}</span>
          </div>
        ),
      },
      {
        accessorKey: 'isActive',
        header: 'Status',
        cell: ({ row }) => <ProjectStatusBadge isActive={row.original.isActive} />,
      },
      {
        accessorKey: 'createdAt',
        header: 'Created Date',
        cell: ({ row }) => <span className="text-sm tabular-nums text-text-secondary">{formatProjectDate(row.original.createdAt)}</span>,
      },
      {
        id: 'actions',
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            <Button asChild type="button" variant="outline" size="sm" className="h-8">
              <Link to={`${projectDetailBasePath}/${row.original.id}`} state={{ returnTo: location.pathname + location.search }}>
                <Eye className="size-4" />
                View
              </Link>
            </Button>
            {canManageProjectDetails ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Open project actions">
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuLabel>Actions</DropdownMenuLabel>
                  <DropdownMenuItem
                    onSelect={() => setEditingProjectId(row.original.id)}
                  >
                    <Pencil className="size-4" />
                    Edit project
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {row.original.isActive ? (
                    <DropdownMenuItem
                      className="text-error focus:text-error"
                      onSelect={() => setProjectPendingDeactivation(row.original)}
                    >
                      <Power className="size-4" />
                      Deactivate
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem
                      disabled={updateProjectMutation.isPending}
                      onSelect={async () => {
                        try {
                          await updateProjectMutation.mutateAsync({ id: row.original.id, payload: { isActive: true } })
                          toast.success('Project reactivated')
                        } catch (error) {
                          toast.error(getErrorMessage(error, { context: 'update' }))
                        }
                      }}
                    >
                      <Power className="size-4" />
                      {updateProjectMutation.isPending && updateProjectMutation.variables?.id === row.original.id ? 'Reactivating...' : 'Reactivate'}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        ),
      },
    ],
    [canManageProjectDetails, location.pathname, location.search, projectDetailBasePath, setEditingProjectId, updateProjectMutation],
  )

  const handleCreateProject = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const trimmedName = newProjectName.trim()
    if (!trimmedName) {
      toast.error('Project name is required.')
      return
    }

    try {
      const payload = {
        name: trimmedName,
        description: optionalProjectField(newProjectDescription),
        client: optionalProjectField(newProjectClient),
        location: optionalProjectField(newProjectLocation),
        projectType: optionalProjectField(newProjectType),
        ...(canManageAssignments && newProjectAssignedUserIds.length > 0
          ? { assignedUserIds: newProjectAssignedUserIds }
          : {}),
      }

      await createProjectMutation.mutateAsync({
        ...payload,
      })
      clearCreateDraft()
      setIsCreateProjectOpen(false)
      toast.success('Project created')
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'create' }))
    }
  }

  const closeEditProject = () => { clearEditDraft(); clearEditingProjectId() }

  const handleUpdateProject = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!editingProject || !editingProjectId || !editDraft.expectedUpdatedAt) {
      return
    }

    const trimmedName = updatedProjectName.trim()
    if (!trimmedName) {
      toast.error('Project name is required.')
      return
    }

    try {
      const refreshed = await projectsQuery.refetch()
      const latestProject = refreshed.data?.find((project) => project.id === editingProjectId)
      if (refreshed.isError || !latestProject || latestProject.updatedAt !== editDraft.expectedUpdatedAt) {
        toast.error('This project changed while you were editing. Your draft is retained; cancel to discard it.')
        return
      }
      await updateProjectMutation.mutateAsync({
        id: latestProject.id,
        payload: {
          name: trimmedName,
          description: optionalProjectField(updatedProjectDescription),
          client: optionalProjectField(updatedProjectClient),
          location: optionalProjectField(updatedProjectLocation),
          projectType: optionalProjectField(updatedProjectType),
          ...(canManageAssignments ? { assignedUserIds: updatedProjectAssignedUserIds } : {}),
        },
      })
      closeEditProject()
      toast.success('Project updated')
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'update' }))
    }
  }

  return (
    <section className="space-y-6">
      <PageHeader
        title="Project Management"
        subtitle="Track and maintain active and inactive project records"
        action={
          canManageProjectDetails ? (
            <Button type="button" onClick={() => setIsCreateProjectOpen(true)}>
              Create project
            </Button>
          ) : null
        }
      />

      {editingProjectId && !projectsQuery.isLoading && !projectsQuery.isError && !editingProject ? <p role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning bg-pending-bg px-3 py-2 text-sm text-pending-text">The project for this retained edit is no longer available. Your draft is still in this tab.<Button type="button" variant="secondary" size="sm" onClick={closeEditProject}>Discard draft</Button></p> : null}

      <DataTable
        data={filteredProjects}
        columns={columns}
        title="Projects"
        description="Browse project records, lifecycle state, and creation history."
        resultsLabel="projects"
        searchPlaceholder="Search projects..."
        getRowId={(project) => project.id}
        filters={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="secondary" size="sm" className="relative h-9">
                <Filter className="size-4" />
                Filter
                {hasActiveFilters ? <span className="absolute -right-1 -top-1 size-2 rounded-full bg-brand-600" /> : null}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel>Status</DropdownMenuLabel>
              {(Object.keys(projectStatusFilterLabels) as ProjectStatusFilter[]).map((filter) => (
                <DropdownMenuCheckboxItem
                  key={filter}
                  checked={statusFilter === filter}
                  onCheckedChange={() => setStatusFilter(filter)}
                >
                  {projectStatusFilterLabels[filter]}
                </DropdownMenuCheckboxItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Created</DropdownMenuLabel>
              {(Object.keys(projectDateFilterLabels) as ProjectDateFilter[]).map((filter) => (
                <DropdownMenuCheckboxItem
                  key={filter}
                  checked={dateFilter === filter}
                  onCheckedChange={() => setDateFilter(filter)}
                >
                  {projectDateFilterLabels[filter]}
                </DropdownMenuCheckboxItem>
              ))}
              {hasActiveFilters ? (
                <>
                  <DropdownMenuSeparator />
                  <Button type="button" variant="ghost" size="sm" className="w-full justify-start" onClick={clearFilters}>
                    Clear filters
                  </Button>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        }
        isLoading={projectsQuery.isLoading}
        hasError={projectsQuery.isError}
        errorTitle="Unable to load projects"
        errorDescription={getErrorMessage(projectsQuery.error, { context: 'load' })}
        emptyTitle="No projects found"
        emptyDescription="Projects will appear here once created."
      />

      <Dialog
        open={isCreateProjectOpen}
        onOpenChange={(open) => {
          setIsCreateProjectOpen(open)
          if (!open) {
            clearCreateDraft()
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Project</DialogTitle>
            <DialogDescription>Add a new project to use across requests.</DialogDescription>
          </DialogHeader>

          <form className="space-y-4" onSubmit={handleCreateProject}>
            <div>
              <label htmlFor="new-project-name" className="mb-1.5 block text-sm font-medium text-text-primary">
                Project name
              </label>
              <Input
                id="new-project-name"
                value={newProjectName}
                onChange={(event) => setNewProjectName(event.target.value)}
                placeholder="Enter project name"
                disabled={createProjectMutation.isPending}
              />
            </div>

            <div>
              <label htmlFor="new-project-description" className="mb-1.5 block text-sm font-medium text-text-primary">
                Description (optional)
              </label>
              <Input
                id="new-project-description"
                value={newProjectDescription}
                onChange={(event) => setNewProjectDescription(event.target.value)}
                placeholder="Add project details"
                disabled={createProjectMutation.isPending}
              />
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="new-project-client" className="mb-1.5 block text-sm font-medium text-text-primary">
                  Client (optional)
                </label>
                <Input
                  id="new-project-client"
                  value={newProjectClient}
                  onChange={(event) => setNewProjectClient(event.target.value)}
                  placeholder="Client name"
                  disabled={createProjectMutation.isPending}
                />
              </div>

              <div>
                <label htmlFor="new-project-location" className="mb-1.5 block text-sm font-medium text-text-primary">
                  Location (optional)
                </label>
                <Input
                  id="new-project-location"
                  value={newProjectLocation}
                  onChange={(event) => setNewProjectLocation(event.target.value)}
                  placeholder="Site or campus"
                  disabled={createProjectMutation.isPending}
                />
              </div>
            </div>

            <div>
              <label htmlFor="new-project-type" className="mb-1.5 block text-sm font-medium text-text-primary">
                Project type (optional)
              </label>
              <Input
                id="new-project-type"
                value={newProjectType}
                onChange={(event) => setNewProjectType(event.target.value)}
                placeholder="Garden Renovation"
                disabled={createProjectMutation.isPending}
              />
            </div>

            {canManageAssignments ? (
              <AssignedUsersField
                idPrefix="new-project-assignee"
                selectedUserIds={newProjectAssignedUserIds}
                disabled={createProjectMutation.isPending}
                onToggle={(userId) => toggleAssignedUser(userId, newProjectAssignedUserIds, setNewProjectAssignedUserIds)}
              />
            ) : null}

            <DialogFormActions
              isSubmitting={createProjectMutation.isPending}
              submitLabel="Create Project"
              submittingLabel="Creating..."
              onCancel={() => setIsCreateProjectOpen(false)}
            />
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(editingProjectId && editingProject)}
        onOpenChange={(open) => { if (!open) closeEditProject() }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update Project</DialogTitle>
            <DialogDescription>Update project details for future requests.</DialogDescription>
          </DialogHeader>

          <form className="space-y-4" onSubmit={handleUpdateProject}>
            {editConflict ? <p role="alert" className="rounded-lg border border-warning bg-pending-bg px-3 py-2 text-sm text-pending-text">This project changed since the draft was started. Your edits are retained but cannot be saved over the newer project. Cancel to discard this draft.</p> : null}
            <div>
              <label htmlFor="update-project-name" className="mb-1.5 block text-sm font-medium text-text-primary">
                Project name
              </label>
              <Input
                id="update-project-name"
                value={updatedProjectName}
                onChange={(event) => setUpdatedProjectName(event.target.value)}
                placeholder="Enter project name"
                disabled={updateProjectMutation.isPending}
              />
            </div>

            <div>
              <label
                htmlFor="update-project-description"
                className="mb-1.5 block text-sm font-medium text-text-primary"
              >
                Description (optional)
              </label>
              <Input
                id="update-project-description"
                value={updatedProjectDescription}
                onChange={(event) => setUpdatedProjectDescription(event.target.value)}
                placeholder="Add project details"
                disabled={updateProjectMutation.isPending}
              />
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="update-project-client" className="mb-1.5 block text-sm font-medium text-text-primary">
                  Client (optional)
                </label>
                <Input
                  id="update-project-client"
                  value={updatedProjectClient}
                  onChange={(event) => setUpdatedProjectClient(event.target.value)}
                  placeholder="Client name"
                  disabled={updateProjectMutation.isPending}
                />
              </div>

              <div>
                <label htmlFor="update-project-location" className="mb-1.5 block text-sm font-medium text-text-primary">
                  Location (optional)
                </label>
                <Input
                  id="update-project-location"
                  value={updatedProjectLocation}
                  onChange={(event) => setUpdatedProjectLocation(event.target.value)}
                  placeholder="Site or campus"
                  disabled={updateProjectMutation.isPending}
                />
              </div>
            </div>

            <div>
              <label htmlFor="update-project-type" className="mb-1.5 block text-sm font-medium text-text-primary">
                Project type (optional)
              </label>
              <Input
                id="update-project-type"
                value={updatedProjectType}
                onChange={(event) => setUpdatedProjectType(event.target.value)}
                placeholder="Garden Renovation"
                disabled={updateProjectMutation.isPending}
              />
            </div>

            {canManageAssignments ? (
              <AssignedUsersField
                idPrefix="update-project-assignee"
                selectedUserIds={updatedProjectAssignedUserIds}
                initialUsers={(editingProject?.assignments ?? []).map((assignment) => assignment.user).filter(isAssignableUserOption)}
                disabled={updateProjectMutation.isPending}
                onToggle={(userId) =>
                  toggleAssignedUser(userId, updatedProjectAssignedUserIds, setUpdatedProjectAssignedUserIds)
                }
              />
            ) : null}

            <DialogFormActions
              isSubmitting={updateProjectMutation.isPending}
              submitLabel="Save Changes"
              submittingLabel="Saving..."
              onCancel={closeEditProject}
            />
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(projectPendingDeactivation)}
        onOpenChange={(open) => {
          if (!open) {
            setProjectPendingDeactivation(null)
          }
        }}
        title="Deactivate project"
        description={`Are you sure you want to deactivate ${projectPendingDeactivation?.name ?? 'this project'}?`}
        confirmLabel="Deactivate"
        variant="destructive"
        isLoading={deactivateProjectMutation.isPending}
        onConfirm={async () => {
          if (!projectPendingDeactivation) {
            return
          }

          try {
            await deactivateProjectMutation.mutateAsync(projectPendingDeactivation.id)
            toast.success('Project deactivated')
          } catch (error) {
            toast.error(getErrorMessage(error, { context: 'update' }))
            throw error
          }
        }}
      />
    </section>
  )
}
