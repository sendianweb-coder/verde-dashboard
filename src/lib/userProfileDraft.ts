import type { UserRole } from '@/types/auth'
import type { User } from '@/types/user'

export type UserProfileValues = Pick<User, 'name' | 'email' | 'role' | 'isActive'>
export type UserProfileBaseline = UserProfileValues & Pick<User, 'id' | 'updatedAt'>
export type UserProfileDraft = { baseline: UserProfileBaseline; values: UserProfileValues }

const userRoles: UserRole[] = ['SUPER_ADMIN', 'ADMIN', 'STORE_KEEPER', 'EMPLOYEE', 'ACCOUNTANT']

export function createUserProfileDraft(profile: User): UserProfileDraft {
  const { id, updatedAt, name, email, role, isActive } = profile
  const baseline = { id, updatedAt, name, email, role, isActive }
  return { baseline, values: { name, email, role, isActive } }
}

export function validateUserProfileDraft(value: unknown): UserProfileDraft | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as Partial<UserProfileDraft>
  const baseline = candidate.baseline
  const values = candidate.values
  if (!baseline || !values || typeof baseline !== 'object' || typeof values !== 'object') return null
  if (Object.keys(candidate).some((key) => !['baseline', 'values'].includes(key))) return null
  if (Object.keys(baseline).some((key) => !['id', 'updatedAt', 'name', 'email', 'role', 'isActive'].includes(key))) return null
  if (Object.keys(values).some((key) => !['name', 'email', 'role', 'isActive'].includes(key))) return null
  if (typeof baseline.id !== 'string' || typeof baseline.updatedAt !== 'string' || typeof baseline.name !== 'string' || typeof baseline.email !== 'string' || !userRoles.includes(baseline.role as UserRole) || typeof baseline.isActive !== 'boolean') return null
  if (typeof values.name !== 'string' || typeof values.email !== 'string' || !userRoles.includes(values.role as UserRole) || typeof values.isActive !== 'boolean') return null
  return candidate as UserProfileDraft
}

export function hasUserProfileBaselineConflict(draft: UserProfileDraft, profile: User): boolean {
  const current = createUserProfileDraft(profile).baseline
  return Object.keys(current).some((key) => current[key as keyof UserProfileBaseline] !== draft.baseline[key as keyof UserProfileBaseline])
}

export function hasUserProfileChanges(draft: UserProfileDraft): boolean {
  return Object.keys(draft.values).some((key) => draft.values[key as keyof UserProfileValues] !== draft.baseline[key as keyof UserProfileValues])
}
