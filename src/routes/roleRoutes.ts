import type { UserRole } from '@/types/auth'

export const roleRoutes: Record<UserRole, string> = {
  SUPER_ADMIN: '/admin/dashboard',
  ADMIN: '/admin/dashboard',
  STORE_KEEPER: '/store-keeper/dashboard',
  EMPLOYEE: '/employee/dashboard',
  ACCOUNTANT: '/accounts',
}
