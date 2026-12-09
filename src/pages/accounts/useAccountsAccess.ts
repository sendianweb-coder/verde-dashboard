import { useAuthStore } from '@/store/authStore'
import { canAccessAccounts } from '@/lib/roles'

export interface AccountsAccess {
  /** Full accounting access: create/edit/post/issue/void/reverse/pay. */
  canManage: boolean
}

export function useAccountsAccess(): AccountsAccess {
  const role = useAuthStore((state) => state.user?.role)

  return { canManage: canAccessAccounts(role) }
}
