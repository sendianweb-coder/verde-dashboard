import type { ColumnDef } from '@tanstack/react-table'
import { zodResolver } from '@hookform/resolvers/zod'
import { Calendar, CircleDot, Eye, EyeOff, Filter, KeyRound, MoreHorizontal, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { PageHeader } from '@/components/layout/PageHeader'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { DataTable } from '@/components/shared/DataTable'
import { DialogFormActions } from '@/components/shared/DialogFormActions'
import { FormField } from '@/components/shared/FormField'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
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
import { useCreateUser, useDeleteUser, useResetUserPassword, useUsers } from '@/hooks/useUsers'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { getErrorMessage } from '@/lib/errors'
import { assignableRoles, isSuperAdmin } from '@/lib/roles'
import { cn } from '@/lib/utils'
import {
  createUserSchema,
  resetUserPasswordSchema,
  type CreateUserFormValues,
  type ResetUserPasswordFormValues,
} from '@/lib/validators'
import { useAuthStore } from '@/store/authStore'
import type { User } from '@/types/user'

type UserStatusFilter = 'all' | 'active' | 'inactive'
type UserDateFilter = 'all' | 'today' | 'yesterday' | 'last7days' | 'last30days'
type UserListBrowse = { roleFilter: 'all' | User['role']; statusFilter: UserStatusFilter; dateFilter: UserDateFilter }
type SafeCreateUserDraft = Pick<CreateUserFormValues, 'name' | 'email' | 'role'>
const EMPTY_USER_LIST_BROWSE: UserListBrowse = { roleFilter: 'all', statusFilter: 'all', dateFilter: 'all' }
const EMPTY_SAFE_USER_DRAFT: SafeCreateUserDraft = { name: '', email: '', role: 'EMPLOYEE' }
const validateUserListBrowse = (value: unknown): UserListBrowse | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as UserListBrowse
  return (candidate.roleFilter === 'all' || Object.hasOwn(roleLabels, candidate.roleFilter)) && ['all', 'active', 'inactive'].includes(candidate.statusFilter) && ['all', 'today', 'yesterday', 'last7days', 'last30days'].includes(candidate.dateFilter) ? candidate : null
}
const validateSafeUserDraft = (value: unknown): SafeCreateUserDraft | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as SafeCreateUserDraft
  return typeof candidate.name === 'string' && typeof candidate.email === 'string' && Object.hasOwn(roleLabels, candidate.role) ? candidate : null
}

const roleLabels: Record<User['role'], string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  STORE_KEEPER: 'Store Keeper',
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

const statusFilterLabels: Record<UserStatusFilter, string> = {
  all: 'All Status',
  active: 'Active',
  inactive: 'Inactive',
}

const dateFilterLabels: Record<UserDateFilter, string> = {
  all: 'Joined Date',
  today: 'Today',
  yesterday: 'Yesterday',
  last7days: 'Last 7 days',
  last30days: 'Last 30 days',
}

const userDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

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

function UserRoleBadge({ role }: { role: User['role'] }) {
  return (
    <span className={cn('inline-flex rounded-md px-2 py-0.5 text-xs font-medium', roleStyles[role])}>
      {roleLabels[role]}
    </span>
  )
}

function UserStatusBadge({ isActive }: { isActive: boolean }) {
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

function formatUserDate(value: string) {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return 'Unknown'
  }

  return userDateFormatter.format(date)
}

function isWithinDateFilter(value: string, filter: UserDateFilter) {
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
  const startOfYesterday = startOfToday - day

  if (filter === 'today') {
    return timestamp >= startOfToday && timestamp < startOfTomorrow
  }

  if (filter === 'yesterday') {
    return timestamp >= startOfYesterday && timestamp < startOfToday
  }

  if (filter === 'last7days') {
    return timestamp >= now - 7 * day && timestamp <= now
  }

  return timestamp >= now - 30 * day && timestamp <= now
}

export function AdminUsersPage() {
  const navigate = useNavigate()
  const [userBrowse, setUserBrowse] = usePageSessionState('admin-users-browse', EMPTY_USER_LIST_BROWSE, true, validateUserListBrowse)
  const { roleFilter, statusFilter, dateFilter } = userBrowse
  const setRoleFilter = (roleFilter: UserListBrowse['roleFilter']) => setUserBrowse((current) => ({ ...current, roleFilter }))
  const setStatusFilter = (statusFilter: UserStatusFilter) => setUserBrowse((current) => ({ ...current, statusFilter }))
  const setDateFilter = (dateFilter: UserDateFilter) => setUserBrowse((current) => ({ ...current, dateFilter }))
  const [createDraft, setCreateDraft, clearCreateDraft, createDraftRestored] = usePageSessionState('admin-create-user-draft', EMPTY_SAFE_USER_DRAFT, true, validateSafeUserDraft)
  const createDraftHydrated = useRef(false)
  const [isCreateUserOpen, setIsCreateUserOpen] = useState(createDraftRestored && Boolean(createDraft.name || createDraft.email || createDraft.role !== 'EMPLOYEE'))
  const [userPendingDeletion, setUserPendingDeletion] = useState<User | null>(null)
  const [userPendingPasswordReset, setUserPendingPasswordReset] = useState<User | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [showResetPassword, setShowResetPassword] = useState(false)
  const [showResetPasswordConfirm, setShowResetPasswordConfirm] = useState(false)
  const usersQuery = useUsers()
  const currentUserRole = useAuthStore((state) => state.user?.role)
  // The server refuses these anyway; hiding them keeps an admin from starting a
  // request that can only fail.
  const canManageUser = useCallback((user: User) => isSuperAdmin(currentUserRole) || user.role !== 'SUPER_ADMIN', [currentUserRole])
  const createUserRoleOptions = assignableRoles(currentUserRole)
  const createUserMutation = useCreateUser()
  const deleteUserMutation = useDeleteUser()
  const resetPasswordMutation = useResetUserPassword()

  const {
    register,
    handleSubmit,
    reset: resetCreateUserForm,
    watch: watchCreateUserForm,
    formState: { errors },
  } = useForm<CreateUserFormValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: {
      name: '',
      email: '',
      role: 'EMPLOYEE',
      password: '',
    },
  })

  const {
    register: registerResetPassword,
    handleSubmit: handleSubmitResetPassword,
    reset: resetResetPasswordForm,
    formState: { errors: resetPasswordErrors },
  } = useForm<ResetUserPasswordFormValues>({
    resolver: zodResolver(resetUserPasswordSchema),
    defaultValues: {
      password: '',
      confirmPassword: '',
    },
  })

  useEffect(() => {
    if (!createDraftHydrated.current) {
      if (createDraftRestored) {
        resetCreateUserForm({ ...createDraft, password: '' })
        if (createDraft.name || createDraft.email || createDraft.role !== 'EMPLOYEE') setIsCreateUserOpen(true)
      }
      createDraftHydrated.current = true
    }
  }, [createDraft, createDraftRestored, resetCreateUserForm])

  useEffect(() => {
    if (!createDraftHydrated.current) return
    const subscription = watchCreateUserForm((values) => setCreateDraft({ name: values.name ?? '', email: values.email ?? '', role: values.role ?? 'EMPLOYEE' }))
    return () => subscription.unsubscribe()
  }, [setCreateDraft, watchCreateUserForm])

  const filteredUsers = useMemo(() => {
    const users = usersQuery.data ?? []

    return users
      .filter((user) => roleFilter === 'all' || user.role === roleFilter)
      .filter((user) => {
        if (statusFilter === 'all') {
          return true
        }

        return statusFilter === 'active' ? user.isActive : !user.isActive
      })
      .filter((user) => isWithinDateFilter(user.createdAt, dateFilter))
      .sort((firstUser, secondUser) => {
        if (firstUser.isActive === secondUser.isActive) {
          return 0
        }

        return firstUser.isActive ? -1 : 1
      })
  }, [dateFilter, roleFilter, statusFilter, usersQuery.data])

  const hasActiveFilters = roleFilter !== 'all' || statusFilter !== 'all' || dateFilter !== 'all'

  const clearFilters = () => {
    setRoleFilter('all')
    setStatusFilter('all')
    setDateFilter('all')
  }

  const closeResetPasswordDialog = () => {
    setUserPendingPasswordReset(null)
    resetResetPasswordForm()
    setShowResetPassword(false)
    setShowResetPasswordConfirm(false)
  }

  const columns = useMemo<Array<ColumnDef<User>>>(
    () => [
      {
        accessorKey: 'name',
        header: 'User',
        cell: ({ row }) => {
          const user = row.original

          return (
            <div className="flex items-center gap-2.5">
              <Avatar className="size-7">
                <AvatarFallback className="text-[10px] font-semibold">{getUserInitials(user.name)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="font-medium text-text-primary">{user.name}</p>
              </div>
            </div>
          )
        },
      },
      {
        accessorKey: 'email',
        header: 'Email Address',
        cell: ({ row }) => <span className="text-sm text-text-secondary">{row.original.email}</span>,
      },
      {
        accessorKey: 'role',
        header: 'Role',
        cell: ({ row }) => <UserRoleBadge role={row.original.role} />,
      },
      {
        accessorKey: 'isActive',
        header: 'Status',
        cell: ({ row }) => <UserStatusBadge isActive={row.original.isActive} />,
      },
      {
        accessorKey: 'createdAt',
        header: 'Joined Date',
        cell: ({ row }) => <span className="text-sm tabular-nums text-text-secondary">{formatUserDate(row.original.createdAt)}</span>,
      },
      {
        id: 'actions',
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            <Button variant="ghost" size="sm" className="h-8 gap-1.5" asChild>
              <Link to={`/admin/users/${row.original.id}`} aria-label={`View activity for ${row.original.name}`}>
                <Eye className="size-4" aria-hidden />
                View activity
              </Link>
            </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Open user actions">
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuLabel>Actions</DropdownMenuLabel>
              <DropdownMenuItem onSelect={() => navigate(`/admin/users/${row.original.id}`)}>
                <Eye className="size-4" />
                View profile
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setUserPendingPasswordReset(row.original)} disabled={!canManageUser(row.original)}>
                <KeyRound className="size-4" />
                Reset password
              </DropdownMenuItem>
              {row.original.isActive ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="text-error focus:text-error" onSelect={() => setUserPendingDeletion(row.original)} disabled={!canManageUser(row.original)}>
                    <Trash2 className="size-4" />
                    Delete user
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
          </div>
        ),
      },
    ],
    [navigate, canManageUser],
  )

  const handleCreateUser = async (values: CreateUserFormValues) => {
    try {
      await createUserMutation.mutateAsync(values)
      toast.success('User created successfully')
      clearCreateDraft()
      setIsCreateUserOpen(false)
      resetCreateUserForm()
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'create' }))
    }
  }

  const handleResetPassword = async (values: ResetUserPasswordFormValues) => {
    if (!userPendingPasswordReset) {
      return
    }

    try {
      await resetPasswordMutation.mutateAsync({
        id: userPendingPasswordReset.id,
        password: values.password,
      })
      toast.success('Password reset successfully')
      closeResetPasswordDialog()
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'update' }))
    }
  }

  return (
    <section className="space-y-6">
      <PageHeader
        title="User Management"
        subtitle="Manage staff access and account status"
        action={
          <Button type="button" onClick={() => setIsCreateUserOpen(true)}>
            Create User
          </Button>
        }
      />
      <DataTable
        title="User List"
        data={filteredUsers}
        columns={columns}
        enableRowSelection
        getRowId={(user) => user.id}
        resultsLabel="users"
        searchPlaceholder="Search users..."
        initialPageSize={10}
        filters={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="sm" className="h-9 gap-2">
                <Filter className="size-4" />
                Filter
                {hasActiveFilters ? <span className="size-1.5 rounded-full bg-brand-600" /> : null}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="text-xs text-text-secondary">Role</DropdownMenuLabel>
              <DropdownMenuCheckboxItem checked={roleFilter === 'all'} onCheckedChange={() => setRoleFilter('all')}>
                All Roles
              </DropdownMenuCheckboxItem>
              {(Object.keys(roleLabels) as Array<User['role']>).map((role) => (
                <DropdownMenuCheckboxItem key={role} checked={roleFilter === role} onCheckedChange={() => setRoleFilter(role)}>
                  {roleLabels[role]}
                </DropdownMenuCheckboxItem>
              ))}

              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-text-secondary">Status</DropdownMenuLabel>
              {(Object.keys(statusFilterLabels) as UserStatusFilter[]).map((status) => (
                <DropdownMenuCheckboxItem key={status} checked={statusFilter === status} onCheckedChange={() => setStatusFilter(status)}>
                  <span className="flex items-center gap-2">
                    <CircleDot className="size-3.5 text-text-muted" />
                    {statusFilterLabels[status]}
                  </span>
                </DropdownMenuCheckboxItem>
              ))}

              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-text-secondary">Joined Date</DropdownMenuLabel>
              {(Object.keys(dateFilterLabels) as UserDateFilter[]).map((dateKey) => (
                <DropdownMenuCheckboxItem key={dateKey} checked={dateFilter === dateKey} onCheckedChange={() => setDateFilter(dateKey)}>
                  <span className="flex items-center gap-2">
                    <Calendar className="size-3.5 text-text-muted" />
                    {dateFilterLabels[dateKey]}
                  </span>
                </DropdownMenuCheckboxItem>
              ))}

              {hasActiveFilters ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={clearFilters}>Clear filters</DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        }
        isLoading={usersQuery.isLoading}
        hasError={usersQuery.isError}
        errorTitle="Unable to load users"
        errorDescription={getErrorMessage(usersQuery.error, { context: 'load' })}
        emptyTitle="No users found"
        emptyDescription="Users created by admin will appear here."
      />

      <ConfirmDialog
        open={Boolean(userPendingDeletion)}
        onOpenChange={(open) => {
          if (!open) {
            setUserPendingDeletion(null)
          }
        }}
        title="Delete user"
        description={
          userPendingDeletion
            ? `Are you sure you want to delete ${userPendingDeletion.name}? This action cannot be undone.`
            : 'Are you sure you want to delete this user account? This action cannot be undone.'
        }
        confirmLabel="Delete"
        variant="destructive"
        isLoading={deleteUserMutation.isPending}
        onConfirm={async () => {
          if (!userPendingDeletion) {
            return
          }

          try {
            await deleteUserMutation.mutateAsync(userPendingDeletion.id)
            toast.success('User deleted')
          } catch (error) {
            toast.error(getErrorMessage(error, { context: 'update' }))
            throw error
          }
        }}
      />

      <Dialog
        open={Boolean(userPendingPasswordReset)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            closeResetPasswordDialog()
          }
        }}
      >
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Reset password</DialogTitle>
            <DialogDescription>
              {userPendingPasswordReset
                ? `Set a new temporary password for ${userPendingPasswordReset.name}.`
                : 'Set a new temporary password for this user.'}
            </DialogDescription>
          </DialogHeader>

          <form className="space-y-4" onSubmit={handleSubmitResetPassword(handleResetPassword)}>
            <FormField htmlFor="reset-user-password" label="New password" error={resetPasswordErrors.password?.message}>
              <div className="relative">
                <Input
                  id="reset-user-password"
                  type={showResetPassword ? 'text' : 'password'}
                  placeholder="Enter new temporary password"
                  className="pr-10"
                  disabled={resetPasswordMutation.isPending}
                  {...registerResetPassword('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowResetPassword(!showResetPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted transition-colors hover:text-text-primary focus:outline-none disabled:opacity-50"
                  disabled={resetPasswordMutation.isPending}
                  aria-label={showResetPassword ? 'Hide password' : 'Show password'}
                >
                  {showResetPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </FormField>

            <FormField
              htmlFor="reset-user-confirm-password"
              label="Confirm password"
              error={resetPasswordErrors.confirmPassword?.message}
            >
              <div className="relative">
                <Input
                  id="reset-user-confirm-password"
                  type={showResetPasswordConfirm ? 'text' : 'password'}
                  placeholder="Confirm new temporary password"
                  className="pr-10"
                  disabled={resetPasswordMutation.isPending}
                  {...registerResetPassword('confirmPassword')}
                />
                <button
                  type="button"
                  onClick={() => setShowResetPasswordConfirm(!showResetPasswordConfirm)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted transition-colors hover:text-text-primary focus:outline-none disabled:opacity-50"
                  disabled={resetPasswordMutation.isPending}
                  aria-label={showResetPasswordConfirm ? 'Hide confirmation password' : 'Show confirmation password'}
                >
                  {showResetPasswordConfirm ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </FormField>

            <DialogFormActions
              isSubmitting={resetPasswordMutation.isPending}
              submitLabel="Reset Password"
              submittingLabel="Resetting..."
              onCancel={closeResetPasswordDialog}
            />
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={isCreateUserOpen}
        onOpenChange={(nextOpen) => {
          setIsCreateUserOpen(nextOpen)
          if (!nextOpen) {
            clearCreateDraft()
            setShowPassword(false)
            resetCreateUserForm()
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create User</DialogTitle>
            <DialogDescription>Add a new team member account with an initial role.</DialogDescription>
          </DialogHeader>

          <form className="space-y-4" onSubmit={handleSubmit(handleCreateUser)}>
            <div className="grid gap-4 md:grid-cols-2">
              <FormField htmlFor="create-user-name" label="Full name" error={errors.name?.message}>
                <Input
                  id="create-user-name"
                  placeholder="Enter full name"
                  disabled={createUserMutation.isPending}
                  {...register('name')}
                />
              </FormField>

              <FormField htmlFor="create-user-email" label="Email" error={errors.email?.message}>
                <Input
                  id="create-user-email"
                  type="email"
                  placeholder="Enter email address"
                  disabled={createUserMutation.isPending}
                  {...register('email')}
                />
              </FormField>

              <FormField htmlFor="create-user-role" label="Role" error={errors.role?.message}>
                <select
                  id="create-user-role"
                  className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-text-primary focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600"
                  disabled={createUserMutation.isPending}
                  {...register('role')}
                >
                  {createUserRoleOptions.map((role) => (
                    <option key={role} value={role}>{roleLabels[role]}</option>
                  ))}
                </select>
              </FormField>

              <FormField htmlFor="create-user-password" label="Password" error={errors.password?.message}>
                <div className="relative">
                  <Input
                    id="create-user-password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Enter temporary password"
                    className="pr-10"
                    disabled={createUserMutation.isPending}
                    {...register('password')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted transition-colors hover:text-text-primary focus:outline-none disabled:opacity-50"
                    disabled={createUserMutation.isPending}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </FormField>
            </div>

            <DialogFormActions
              isSubmitting={createUserMutation.isPending}
              submitLabel="Create User"
              submittingLabel="Creating..."
              onCancel={() => setIsCreateUserOpen(false)}
            />
          </form>
        </DialogContent>
      </Dialog>
    </section>
  )
}
