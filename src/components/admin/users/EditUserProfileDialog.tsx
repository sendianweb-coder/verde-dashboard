import { useState, type Dispatch, type FormEvent, type SetStateAction } from 'react'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { DialogFormActions } from '@/components/shared/DialogFormActions'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useUpdateUser } from '@/hooks/useUsers'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { getErrorMessage } from '@/lib/errors'
import { assignableRoles } from '@/lib/roles'
import { createUserProfileDraft, hasUserProfileBaselineConflict, hasUserProfileChanges, validateUserProfileDraft } from '@/lib/userProfileDraft'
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
  refreshProfile: () => Promise<User | undefined>
}

interface ProfileFormProps {
  profile: User
  refreshProfile: () => Promise<User | undefined>
  onClose: () => void
  draft: ReturnType<typeof createUserProfileDraft>
  setDraft: Dispatch<SetStateAction<ReturnType<typeof createUserProfileDraft>>>
}

function ProfileForm({ profile, refreshProfile, onClose, draft, setDraft }: ProfileFormProps) {
  const updateUserMutation = useUpdateUser()
  const actorRole = useAuthStore((state) => state.user?.role)
  const roleOptions = [...new Set([profile.role, ...assignableRoles(actorRole)])]
  const hasConflict = hasUserProfileBaselineConflict(draft, profile)
  const [isConfirmingDeactivation, setIsConfirmingDeactivation] = useState(false)

  const save = async () => {
    try {
      const latestProfile = await refreshProfile()
      if (!latestProfile) {
        toast.error('Unable to verify the latest profile. Your draft is retained; try again.')
        return
      }
      if (hasUserProfileBaselineConflict(draft, latestProfile)) {
        toast.error('This profile changed while you were editing. Your draft is retained; cancel to discard it.')
        return
      }
      await updateUserMutation.mutateAsync({
        id: latestProfile.id,
        payload: { name: draft.values.name.trim(), email: draft.values.email.trim(), role: draft.values.role, isActive: draft.values.isActive },
      })
      toast.success('User updated')
      onClose()
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'update' }))
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (profile.isActive && !draft.values.isActive) {
      setIsConfirmingDeactivation(true)
      return
    }
    await save()
  }

  return (
    <>
      <form className="grid gap-4" onSubmit={(event) => void handleSubmit(event)}>
        {hasConflict ? <p role="alert" className="rounded-lg border border-warning bg-pending-bg px-3 py-2 text-sm text-pending-text">This profile changed since the draft was started. Your edits are retained, but cannot be saved over the newer profile. Cancel to discard this draft.</p> : null}
        <div>
          <label className="mb-1.5 block text-sm font-medium text-text-primary" htmlFor="profile-name">
            Name
          </label>
          <Input
            id="profile-name"
            value={draft.values.name}
            onChange={(event) => setDraft((current) => ({ ...current, values: { ...current.values, name: event.target.value } }))}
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
            value={draft.values.email}
            onChange={(event) => setDraft((current) => ({ ...current, values: { ...current.values, email: event.target.value } }))}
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
            value={draft.values.role}
            onChange={(event) => setDraft((current) => ({ ...current, values: { ...current.values, role: event.target.value as UserRole } }))}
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
            checked={draft.values.isActive}
            onChange={(event) => setDraft((current) => ({ ...current, values: { ...current.values, isActive: event.target.checked } }))}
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

export function EditUserProfileDialog({ open, onOpenChange, profile, refreshProfile }: EditUserProfileDialogProps) {
  const [draft, setDraft, clearDraft, restored] = usePageSessionState(`user-profile-edit:${profile.id}`, createUserProfileDraft(profile), true, validateUserProfileDraft)
  const showDraft = open || (restored && hasUserProfileChanges(draft))
  const close = (nextOpen: boolean) => {
    if (!nextOpen) clearDraft()
    onOpenChange(nextOpen)
  }

  return (
    <Dialog open={showDraft} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit profile</DialogTitle>
          <DialogDescription>Update the account name, email, role, or active status.</DialogDescription>
        </DialogHeader>
        <ProfileForm profile={profile} refreshProfile={refreshProfile} onClose={() => close(false)} draft={draft} setDraft={setDraft} />
      </DialogContent>
    </Dialog>
  )
}
