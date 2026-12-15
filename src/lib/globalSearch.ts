import type { UserRole } from '@/types/auth'
import type { GlobalSearchResult } from '@/types/search'

import { hasAdminPowers } from './roles.ts'

export const searchCategories = [
  { key: 'products', label: 'Products' },
  { key: 'requests', label: 'Requests' },
  { key: 'users', label: 'Users' },
  { key: 'projects', label: 'Projects' },
  { key: 'orders', label: 'Orders' },
] as const

export function getSearchResultHref(result: GlobalSearchResult, role: UserRole): string | null {
  const workspace = hasAdminPowers(role) ? 'admin'
    : role === 'STORE_KEEPER' ? 'store-keeper'
      : role === 'EMPLOYEE' ? 'employee'
        : role === 'ACCOUNTANT' ? 'accountant' : null
  if (!workspace || !result.id) return null

  const id = encodeURIComponent(result.id)
  switch (result.category) {
    case 'projects':
      return `/${workspace}/projects/${id}`
    case 'products':
      if (role === 'ACCOUNTANT') return null
      return role === 'EMPLOYEE'
        ? `/employee/requests/new?search=${encodeURIComponent(result.title)}`
        : `/${workspace}/products/${id}`
    case 'requests':
      return role !== 'ACCOUNTANT' && /^REQ-\d{6,}$/.test(result.id)
        ? `/${workspace}/requests/${id}` : null
    case 'users':
      return hasAdminPowers(role) ? `/admin/users/${id}` : null
    case 'orders':
      if (role === 'EMPLOYEE') {
        return /^ORD-\d{6,}$/.test(result.id) ? `/employee/orders?order=${id}` : null
      }
      return role !== 'ACCOUNTANT' && /^[1-9]\d*$/.test(result.id)
        ? `/${workspace}/orders/${id}` : null
  }
}
