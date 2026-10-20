import { useAuthStore } from '@/store/authStore'

export interface AccountsAccess {
  role: string | undefined
  /** Full accounting access: create/edit/post/issue/void/reverse/pay. */
  canManage: boolean
  /** Read-only access to the accounts workspace. */
  canView: boolean
}

export function useAccountsAccess(): AccountsAccess {
  const role = useAuthStore((state) => state.user?.role)
  const canManage = role === 'ADMIN' || role === 'ACCOUNTANT'
  const canView = canManage || role === 'STORE_KEEPER'

  return { role, canManage, canView }
}
