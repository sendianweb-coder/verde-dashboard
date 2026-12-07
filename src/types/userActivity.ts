import type { PaginationMeta } from '@/types/common'
import type { User } from '@/types/user'

export type UserActivityCategory = 'requests' | 'approvals' | 'inventory' | 'projects' | 'accounting' | 'other'

export type UserActivityCategoryFilter = 'all' | UserActivityCategory

export type UserActivityGroupMode = 'date' | 'project' | 'category'

export type UserActivityProjectStatus = 'recorded' | 'none' | 'unknown'

export type UserActivityReferenceKind =
  | 'request'
  | 'product'
  | 'project'
  | 'invoice'
  | 'journal'
  | 'order'
  | 'payment'
  | 'projectTransfer'
  | 'projectStockLot'
  | 'settings'

export interface UserActivityReference {
  kind: UserActivityReferenceKind
  reference: string
  targetId: string | null
  exists: boolean
}

export interface UserActivityStatus {
  from: string | null
  to: string | null
}

export interface UserActivityDetail {
  fields: Array<{ label: string; value: string }>
  references: UserActivityReference[]
}

export interface UserActivityEvent {
  id: string
  entity: string
  action: string
  actionLabel: string
  category: UserActivityCategory
  categoryLabel: string
  occurredAt: string
  day: string
  project: { id: string; name: string } | null
  projectStatus: UserActivityProjectStatus
  record: UserActivityReference | null
  status: UserActivityStatus | null
  detail: UserActivityDetail | null
  groupKey: string
  groupLabel: string
}

export interface UserActivityGroup {
  key: string
  label: string
  count: number
  continuesBefore: boolean
  continuesAfter: boolean
}

export interface UserActivityResult {
  profile: User
  events: UserActivityEvent[]
  groups: UserActivityGroup[]
  pagination: PaginationMeta
}

export interface GetUserActivityParams {
  page?: number
  limit?: number
  group?: UserActivityGroupMode
  category?: UserActivityCategoryFilter
  project?: string
  q?: string
  from?: string
  to?: string
}
