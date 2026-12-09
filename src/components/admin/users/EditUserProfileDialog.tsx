import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { DialogFormActions } from '@/components/shared/DialogFormActions'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useUpdateUser } from '@/hooks/useUsers'
import { getErrorMessage } from '@/lib/errors'
import { assignableRoles } from '@/lib/roles'
import { useAuthStore } from '@/store/authStore'
import type { UserRole } from '@/types/auth'
import type { User } from '@/types/user'

const roleLabels: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super admin',
  ADMIN: 'Admin',
  STORE_KEEPER: 'Store keeper',
  EMPLOYEE: 'Employee',
  ACCOUNTANT: 'Accountant',
}

interface EditUserProfileDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  profile: User
}

interface ProfileFormProps {
  profile: User
  onClose: () => void
}

// Mounted only while the dialog is open, so field state starts from the current profile.
function ProfileForm({ profile, onClose }: ProfileFormProps) {
  const updateUserMutation = useUpdateUser()
  const actorRole = useAuthStore((state) => state.user?.role)
  const roleOptions = [...new Set([profile.role, ...assignableRoles(actorRole)])]
  const [name, setName] = useState(profile.name)
  const [email, setEmail] = useState(profile.email)
  const [role, setRole] = useState<UserRole>(profile.role)
  const [isActive, setIsActive] = useState(profile.isActive)
  const [isConfirmingDeactivation, setIsConfirmingDeactivation] = useState(false)

  const save = async () => {
    try {
      await updateUserMutation.mutateAsync({
        id: profile.id,
        payload: { name: name.trim(), email: email.trim(), role, isActive },
      })
      toast.success('User updated')
      onClose()
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'update' }))
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (profile.isActive && !isActive) {
      setIsConfirmingDeactivation(true)
      return
    }
    await save()
  }

  return (
    <>
      <form className="grid gap-4" onSubmit={(event) => void handleSubmit(event)}>
        <div>
          <label className="mb-1.5 block text-sm font-medium text-text-primary" htmlFor="profile-name">
            Name
          </label>
          <Input
            id="profile-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            minLength={2}
            maxLength={50}
            autoComplete="name"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium text-text-primary" htmlFor="profile-email">
            Email address
          </label>
          <Input
            id="profile-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            autoComplete="email"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium text-text-primary" htmlFor="profile-role">
            Role
          </label>
          <select
            id="profile-role"
            className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-text-primary focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600"
            value={role}
            onChange={(event) => setRole(event.target.value as UserRole)}
          >
            {roleOptions.map((option) => (
              <option key={option} value={option}>
                {roleLabels[option]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-start gap-2.5 rounded-lg border border-border bg-surface px-3 py-2.5">
          <input
            id="profile-active"
            type="checkbox"
            className="mt-0.5 size-4 rounded border-border accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
            checked={isActive}
            onChange={(event) => setIsActive(event.target.checked)}
          />
          <div className="min-w-0">
            <label htmlFor="profile-active" className="text-sm font-medium text-text-primary">
              Active account
            </label>
            <p className="text-xs text-text-secondary">Inactive users cannot sign in. Their recorded activity stays visible.</p>
          </div>
        </div>

        <DialogFormActions
          isSubmitting={updateUserMutation.isPending}
          submitLabel="Save changes"
          onCancel={onClose}
        />
      </form>

      <ConfirmDialog
        open={isConfirmingDeactivation}
        onOpenChange={setIsConfirmingDeactivation}
        title="Deactivate this account?"
        description={`${profile.name} will no longer be able to sign in. Their recorded activity stays visible.`}
        confirmLabel="Deactivate account"
        variant="warning"
        isLoading={updateUserMutation.isPending}
        onConfirm={save}
      />
    </>
  )
}

export function EditUserProfileDialog({ open, onOpenChange, profile }: EditUserProfileDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit profile</DialogTitle>
          <DialogDescription>Update the account name, email, role, or active status.</DialogDescription>
        </DialogHeader>
        <ProfileForm profile={profile} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}
