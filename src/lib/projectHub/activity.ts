/**
 * Pure activity-table branch logic: direction/sign from actual row endpoints,
 * counterpart naming (unavailable, never inferred), and role-safe request/order routes.
 * Kept free of React so `src/lib/projectHub.test.mjs` covers the real rendering branches.
 */
import type { ProjectActivityKind, ProjectActivityRow } from '@/types/projectHub'
import type { UserRole } from '@/types/auth'

/** ADMIN and SUPER_ADMIN share the admin route tree. Kept inline so this module
 * stays free of runtime imports (src/lib/projectHub.test.mjs loads it directly). */
const hasAdminRoutes = (role: UserRole | null | undefined) => role === 'ADMIN' || role === 'SUPER_ADMIN'

export type ActivityDirection = 'in' | 'out'

export type ActivityDirectionRow = Pick<ProjectActivityRow, 'kind' | 'fromProjectId' | 'toProjectId' | 'orderId'>
export type ActivityCounterpartRow = Pick<ProjectActivityRow, 'kind' | 'fromProjectId' | 'toProjectId' | 'orderId' | 'fromProjectName' | 'toProjectName'>

/** Kinds that add material to the viewing project even when no project endpoint is recorded. */
const KIND_INBOUND: ReadonlySet<ProjectActivityKind> = new Set(['WAREHOUSE_TO_PROJECT', 'INTERNAL_USE', 'OPENING', 'CUSTOMER_ORDER'])

/** Kinds whose missing endpoint names still describe the warehouse side of the movement. */
const KIND_WAREHOUSE_SIDE: ReadonlySet<ProjectActivityKind> = new Set(['WAREHOUSE_TO_PROJECT', 'PROJECT_TO_WAREHOUSE', 'INTERNAL_USE'])

/**
 * Direction of a movement relative to the viewed project site, from the actual endpoints:
 * outbound when an endpoint points away from the viewing project, inbound when it points at it.
 * Rows without project endpoints (legacy request/order events) keep per-kind semantics;
 * a linked order return restocks stock instead of leaving for warehouse stores.
 */
export function activityDirection(row: ActivityDirectionRow, projectId: string): ActivityDirection {
  if (row.fromProjectId === projectId) return 'out'
  if (row.toProjectId === projectId) return 'in'
  if (row.kind === 'RETURN' && row.orderId) return 'in'
  return KIND_INBOUND.has(row.kind) ? 'in' : 'out'
}

/** Signed quantity: − leaves the site, + enters it. */
export function activityQuantitySign(direction: ActivityDirection): '+' | '−' {
  return direction === 'in' ? '+' : '−'
}

/** Counterpart of a movement: the recorded other endpoint, warehouse where the kind implies it, else unavailable. */
export function activityCounterpart(row: ActivityCounterpartRow, projectId: string): string {
  const otherName = row.fromProjectId === projectId ? row.toProjectName : row.fromProjectName
  if (otherName) return otherName
  if (KIND_WAREHOUSE_SIDE.has(row.kind)) return 'Warehouse'
  if (row.kind === 'RETURN') return row.orderId ? 'Unavailable' : 'Warehouse'
  // Opening counts and customer-order events name no counterpart; never infer one.
  return 'Unavailable'
}

/** Route trees with a request detail page; ACCOUNTANT has none and keeps plain text. */
const REQUEST_ROLE_BASE: Record<UserRole, string | null> = {
  SUPER_ADMIN: '/admin',
  ADMIN: '/admin',
  STORE_KEEPER: '/store-keeper',
  EMPLOYEE: '/employee',
  ACCOUNTANT: null,
}

/** Only admins have an order detail route; other roles keep plain text. */
export function canLinkRequest(role: UserRole | null | undefined): boolean {
  return Boolean(role && REQUEST_ROLE_BASE[role])
}

export function canLinkOrder(role: UserRole | null | undefined): boolean {
  return hasAdminRoutes(role)
}

/** Role-safe request detail path for the signed-in role, or null when no route exists. */
export function activityRequestRoute(role: UserRole | null | undefined, requestId: string): string | null {
  const base = role ? REQUEST_ROLE_BASE[role] : null
  return base ? `${base}/requests/${requestId}` : null
}

/** Role-safe order detail path, or null when the role has no order detail route. */
export function activityOrderRoute(role: UserRole | null | undefined, orderId: string): string | null {
  return hasAdminRoutes(role) ? `/admin/orders/${orderId}` : null
}
