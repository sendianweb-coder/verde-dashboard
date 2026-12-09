import type { UserRole } from '@/types/auth'

/**
 * SUPER_ADMIN holds every ADMIN capability. UI checks read from here so the
 * hierarchy is stated once; the server still enforces every rule.
 */
export const hasAdminPowers = (role?: UserRole | null): boolean =>
  role === 'ADMIN' || role === 'SUPER_ADMIN'

export const isSuperAdmin = (role?: UserRole | null): boolean => role === 'SUPER_ADMIN'

/** Accounts workspace: admins and accountants only. Store keepers have no accounting access. */
export const canAccessAccounts = (role?: UserRole | null): boolean =>
  hasAdminPowers(role) || role === 'ACCOUNTANT'

/** Roles a super admin may assign. The elevated role is never offered to an admin. */
export const assignableRoles = (actorRole?: UserRole | null): UserRole[] =>
  hasAdminPowers(actorRole)
    ? isSuperAdmin(actorRole)
      ? ['SUPER_ADMIN', 'ADMIN', 'STORE_KEEPER', 'EMPLOYEE', 'ACCOUNTANT']
      : ['ADMIN', 'STORE_KEEPER', 'EMPLOYEE', 'ACCOUNTANT']
    : []
