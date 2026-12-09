export const AUDIT_PAGE_SIZES = [5, 10, 20, 50] as const
export const DEFAULT_AUDIT_PAGE_SIZE = 20
const MAX_FILTER_LENGTH = 120
const MAX_PAGE = 1_000_000
const QATAR_TIME_ZONE = 'Asia/Qatar'

export type AuditView = 'business' | 'security'
export type AuditOutcome = 'SUCCESS' | 'FAILURE'

export interface AuditLogFilters {
  view: AuditView
  actorId: string
  module: string
  action: string
  outcome: AuditOutcome | ''
  from: string
  to: string
  page: number
  limit: number
}

export interface AuditDayGroup<T extends { createdAt: string }> {
  key: string
  label: string
  entries: T[]
}

const qatarDayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: QATAR_TIME_ZONE,
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})
const qatarTimeFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: QATAR_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const qatarDayKeyFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: QATAR_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const actionLabels: Record<string, string> = {
  CREATE: 'Created',
  UPDATE: 'Updated',
  DELETE: 'Deleted',
  APPROVE: 'Approved',
  REJECT: 'Rejected',
  CANCEL: 'Canceled',
  PICKUP: 'Picked up',
  RETURN: 'Returned',
  STATUS_CHANGE: 'Changed status',
  ADJUST_APPROVED_ITEMS: 'Adjusted approved items',
  PROJECT_OPENING: 'Opened',
  PROJECT_LOT_VALUATION: 'Updated valuation',
  PROJECT_TRANSFER: 'Transferred',
  WORKBOOK_IMPORT_PRODUCT_CREATED: 'Imported',
  SETTINGS_UPDATED: 'Updated',
  SETTINGS_IMPORTED: 'Imported',
  INVOICE_ISSUED: 'Issued',
  INVOICE_VOIDED: 'Voided',
  PAYMENT_CREATED: 'Recorded',
  PAYMENT_REVERSED: 'Reversed',
  JOURNAL_POSTED: 'Posted',
  JOURNAL_REVERSED: 'Reversed',
  PRODUCT_UPDATED: 'Updated product',
  INVENTORY_WORKBOOK_UPDATED: 'Edited in inventory workbook',
  PRODUCT_WORDPRESS_SYNC: 'Synced to WordPress',
  LOGIN_SUCCEEDED: 'Signed in',
  LOGIN_FAILED: 'Sign-in failed',
  LOGOUT: 'Signed out',
  PASSWORD_CHANGED: 'Changed own password',
  PASSWORD_RESET: 'Reset password',
  ACCESS_DENIED: 'Access denied',
  USER_CREATED: 'Created user',
  USER_PROFILE_UPDATED: 'Updated user profile',
  USER_ROLE_CHANGED: 'Changed user role',
  USER_ACTIVATION_CHANGED: 'Changed activation',
  USER_DEACTIVATED: 'Deactivated user',
}

const sourceLabels: Record<string, string> = {
  AUDIT: 'Audit log',
  PRODUCT_EDIT: 'Product edit ledger',
  INVENTORY_WORKBOOK_EDIT: 'Inventory workbook ledger',
  PRODUCT_WORDPRESS_SYNC: 'WordPress sync ledger',
}

const safeStatuses = new Set([
  'PENDING',
  'APPROVED',
  'REJECTED',
  'PICKED_UP',
  'COMPLETED',
  'CANCELED',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
])
const safeSettingsSections: Record<string, string> = {
  general: 'General',
  accounting: 'Accounting',
  connections: 'Connections',
  access: 'Access',
}

/** Only these profile fields are ever rendered from a user-changes diff. */
const safeUserFields: Record<string, string> = {
  name: 'Name',
  email: 'Email',
  role: 'Role',
  isActive: 'Active account',
}

const MAX_DIFF_FIELDS = 12

function validPage(value: number): number {
  return Number.isSafeInteger(value) && value > 0 && value <= MAX_PAGE ? value : 1
}

function validLimit(value: number): number {
  return AUDIT_PAGE_SIZES.includes(value as (typeof AUDIT_PAGE_SIZES)[number]) ? value : DEFAULT_AUDIT_PAGE_SIZE
}

function validDay(value: string | null): string {
  const trimmed = (value ?? '').trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : ''
}

export function readAuditFilters(searchParams: URLSearchParams): AuditLogFilters {
  const page = Number(searchParams.get('page'))
  const limit = Number(searchParams.get('limit'))
  const outcome = (searchParams.get('outcome') ?? '').toUpperCase()

  return {
    view: searchParams.get('view') === 'security' ? 'security' : 'business',
    actorId: (searchParams.get('actorId') ?? '').slice(0, MAX_FILTER_LENGTH),
    module: (searchParams.get('module') ?? '').slice(0, MAX_FILTER_LENGTH),
    action: (searchParams.get('action') ?? '').slice(0, MAX_FILTER_LENGTH),
    outcome: outcome === 'SUCCESS' || outcome === 'FAILURE' ? outcome : '',
    from: validDay(searchParams.get('from')),
    to: validDay(searchParams.get('to')),
    page: validPage(page),
    limit: validLimit(limit),
  }
}

export function writeAuditFilters(filters: AuditLogFilters): URLSearchParams {
  const searchParams = new URLSearchParams()
  const actorId = filters.actorId.slice(0, MAX_FILTER_LENGTH)
  const module = filters.module.slice(0, MAX_FILTER_LENGTH)
  const action = filters.action.slice(0, MAX_FILTER_LENGTH)

  if (filters.view === 'security') searchParams.set('view', 'security')
  if (actorId.trim()) searchParams.set('actorId', actorId)
  if (module.trim()) searchParams.set('module', module)
  if (action.trim()) searchParams.set('action', action)
  if (filters.outcome === 'SUCCESS' || filters.outcome === 'FAILURE') searchParams.set('outcome', filters.outcome)
  if (validDay(filters.from)) searchParams.set('from', filters.from)
  if (validDay(filters.to)) searchParams.set('to', filters.to)
  if (filters.page > 1) searchParams.set('page', String(validPage(filters.page)))
  if (filters.limit !== DEFAULT_AUDIT_PAGE_SIZE) searchParams.set('limit', String(validLimit(filters.limit)))

  return searchParams
}

export function buildAuditLogParams(filters: AuditLogFilters) {
  return {
    view: filters.view,
    page: validPage(filters.page),
    limit: validLimit(filters.limit),
    actorId: filters.actorId.trim().slice(0, MAX_FILTER_LENGTH) || undefined,
    module: filters.module.trim().slice(0, MAX_FILTER_LENGTH) || undefined,
    action: filters.action.trim().slice(0, MAX_FILTER_LENGTH) || undefined,
    outcome: filters.outcome || undefined,
    from: validDay(filters.from) || undefined,
    to: validDay(filters.to) || undefined,
  }
}

export function getAuditDayKey(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'unknown'

  const parts = qatarDayKeyFormatter.formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function formatAuditDay(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : qatarDayFormatter.format(date)
}

export function formatAuditTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Time unavailable' : qatarTimeFormatter.format(date)
}

export function formatAuditTimestamp(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date and time unavailable' : `${qatarDayFormatter.format(date)}, ${qatarTimeFormatter.format(date)} Qatar time`
}

export function formatAuditAction(action: string): string {
  const normalized = action.trim()
  if (!normalized) return 'Recorded activity'
  if (Object.hasOwn(actionLabels, normalized)) return actionLabels[normalized]

  return normalized
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
}

export function formatAuditEntity(entity: string): string {
  const normalized = entity.trim()
  if (!normalized) return 'Unknown record'

  return normalized
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\w/, (letter) => letter.toUpperCase())
}

export function formatAuditSource(source: string | undefined): string | null {
  if (!source) return null
  return Object.hasOwn(sourceLabels, source) ? sourceLabels[source] : null
}

export function formatAuditOutcome(outcome: string | null | undefined): string | null {
  if (outcome === 'SUCCESS') return 'Succeeded'
  if (outcome === 'FAILURE') return 'Failed'
  return null
}

export function getSystemActorLabel(actorId: string): string | null {
  switch (actorId.toLowerCase()) {
    case 'system':
      return 'System'
    case 'settings-import':
      return 'Settings import'
    case 'system-provisioning':
      return 'Account provisioning'
    case 'anonymous':
      return 'Unidentified attempt'
    default:
      return null
  }
}

/** Scalar-only rendering: unknown shapes are never dumped into the page. */
function describeValue(value: unknown): string | null {
  if (value === null || value === undefined) return 'None'
  if (value === '[redacted]') return 'Hidden'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'number') return String(value)
  if (typeof value === 'string') {
    if (!value.trim()) return 'None'
    if (value.length > 120) return `${value.slice(0, 120)}…`
    return safeStatuses.has(value) ? formatAuditAction(value.toLowerCase()) : value
  }
  return null
}

function safeRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

export interface AuditDetail {
  label: string
  value: string
}

/**
 * Renders only reviewed fields. Settings diffs keep their existing allowlist;
 * account diffs are limited to name/email/role/isActive. Anything else is hidden.
 */
export function getSafeAuditDetails(metadata: Record<string, unknown> | null): AuditDetail[] {
  if (!metadata) return []

  const details: AuditDetail[] = []
  for (const key of ['from', 'to'] as const) {
    const value = metadata[key]
    if (typeof value === 'string' && safeStatuses.has(value)) {
      details.push({ label: key === 'from' ? 'Previous status' : 'New status', value: formatAuditAction(value.toLowerCase()) })
    }
  }

  const section = metadata.section
  if (typeof section === 'string' && Object.hasOwn(safeSettingsSections, section)) {
    details.push({ label: 'Settings area', value: safeSettingsSections[section] })
  }

  if (metadata.mode === 'CONFIRM_APPROVED_ONLY') {
    details.push({ label: 'Pickup mode', value: 'Confirm approved items' })
  }

  const version = metadata.version
  if (typeof version === 'number' && Number.isSafeInteger(version) && version > 0 && version <= 1_000_000) {
    details.push({ label: 'Settings version', value: String(version) })
  }

  const before = safeRecord(metadata.before)
  const after = safeRecord(metadata.after)
  if (before && after) {
    for (const field of Object.keys(safeUserFields)) {
      if (!Object.hasOwn(before, field) || !Object.hasOwn(after, field)) continue
      const from = describeValue(before[field])
      const to = describeValue(after[field])
      if (from === null || to === null || from === to) continue
      details.push({ label: safeUserFields[field], value: `${from} → ${to}` })
    }
  }

  const changedFields = metadata.changedFields
  if (Array.isArray(changedFields)) {
    const fields = [...new Set(changedFields.filter((field): field is string => typeof field === 'string' && field.length <= 60))]
    if (fields.length > 0) {
      details.push({
        label: `Fields changed (${fields.length})`,
        value: fields.slice(0, MAX_DIFF_FIELDS).join(', ') + (fields.length > MAX_DIFF_FIELDS ? `, +${fields.length - MAX_DIFF_FIELDS} more` : ''),
      })
    }
  }

  const operation = metadata.operation
  if (typeof operation === 'string' && operation.length <= 60) {
    details.push({ label: 'Sync operation', value: formatAuditEntity(operation) })
  }

  const syncStatus = metadata.syncStatus
  if (typeof syncStatus === 'string' && syncStatus.length <= 60) {
    details.push({ label: 'Sync status', value: formatAuditEntity(syncStatus) })
  }

  const reason = metadata.reason
  if (typeof reason === 'string' && reason.length <= 60) {
    details.push({ label: 'Reason', value: formatAuditEntity(reason) })
  }

  return details
}

export function groupAuditEntries<T extends { createdAt: string }>(entries: T[]): AuditDayGroup<T>[] {
  const groups = new Map<string, AuditDayGroup<T>>()

  for (const entry of entries) {
    const key = getAuditDayKey(entry.createdAt)
    let group = groups.get(key)
    if (!group) {
      group = { key, label: key === 'unknown' ? 'Date unavailable' : formatAuditDay(entry.createdAt), entries: [] }
      groups.set(key, group)
    }
    group.entries.push(entry)
  }

  return [...groups.values()]
}
