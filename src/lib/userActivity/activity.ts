import axios from 'axios'
import { CheckCircle2, CircleDot, ClipboardList, FolderKanban, Package, ReceiptText, type LucideIcon } from 'lucide-react'

import { STATUS_COLORS } from '@/lib/constants'
import type { GetUserActivityParams, UserActivityCategory, UserActivityCategoryFilter, UserActivityGroupMode, UserActivityReference, UserActivityStatus } from '@/types/userActivity'

export const QATAR_TIME_ZONE = 'Asia/Qatar'
export const ACTIVITY_PAGE_SIZES = [25, 50, 100] as const

export const ACTIVITY_CATEGORY_OPTIONS: Array<{ value: UserActivityCategoryFilter; label: string }> = [
  { value: 'all', label: 'All categories' },
  { value: 'requests', label: 'Requests' },
  { value: 'approvals', label: 'Approvals' },
  { value: 'inventory', label: 'Inventory' },
  { value: 'projects', label: 'Projects' },
  { value: 'accounting', label: 'Accounting' },
  { value: 'other', label: 'Other' },
]

export const ACTIVITY_GROUP_OPTIONS: Array<{ value: UserActivityGroupMode; label: string }> = [
  { value: 'date', label: 'Date' },
  { value: 'project', label: 'Project' },
  { value: 'category', label: 'Action type' },
]

export const ACTIVITY_CATEGORY_ICONS: Record<UserActivityCategory, LucideIcon> = {
  requests: ClipboardList,
  approvals: CheckCircle2,
  inventory: Package,
  projects: FolderKanban,
  accounting: ReceiptText,
  other: CircleDot,
}

export const ACTIVITY_CATEGORY_TINTS: Record<UserActivityCategory, string> = {
  requests: 'border-border bg-surface text-text-secondary',
  approvals: 'border-brand-100 bg-brand-50 text-brand-700',
  inventory: 'border-border bg-surface text-text-secondary',
  projects: 'border-border bg-surface text-text-secondary',
  accounting: 'border-border bg-surface text-text-secondary',
  other: 'border-border bg-surface text-text-secondary',
}

const qatarTimeFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: QATAR_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const dayKeyFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

const qatarDateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: QATAR_TIME_ZONE,
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

export function formatActivityTime(occurredAt: string): string {
  const date = new Date(occurredAt)
  if (Number.isNaN(date.getTime())) {
    return '--:--'
  }
  return qatarTimeFormatter.format(date)
}

/** "Feb 3, 2027" for a Qatar day key (YYYY-MM-DD), formatted from a UTC date literal. */
export function formatDayKey(dayKey: string): string {
  const [year, month, day] = dayKey.split('-').map(Number)
  if (!year || !month || !day) {
    return dayKey
  }
  return dayKeyFormatter.format(new Date(Date.UTC(year, month - 1, day)))
}

export function formatActivityTimestamp(event: { day: string; occurredAt: string }): string {
  return `${formatDayKey(event.day)} · ${formatActivityTime(event.occurredAt)}`
}

export function formatProfileDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return 'Unknown'
  }
  return qatarDateFormatter.format(date)
}

export function statusBadgeClasses(status: UserActivityStatus): string {
  const label = status.to ?? status.from ?? ''
  const colors = STATUS_COLORS[label.toUpperCase().replace(/ /g, '_')]
  return colors ? `${colors.bg} ${colors.text}` : 'bg-surface text-text-secondary'
}

export function recordHref(reference: UserActivityReference): string | null {
  if (!reference.targetId) {
    return null
  }

  switch (reference.kind) {
    case 'request':
      return `/admin/requests/${reference.targetId}`
    case 'product':
      return `/admin/products/${reference.targetId}`
    case 'project':
      return `/admin/projects/${reference.targetId}`
    case 'invoice':
      return `/accounts/invoices/${reference.targetId}`
    case 'journal':
      return `/accounts/journal/${reference.targetId}`
    default:
      return null
  }
}

export function isCodeReference(kind: UserActivityReference['kind']): boolean {
  return ['request', 'invoice', 'journal', 'order', 'payment'].includes(kind)
}

export interface ActivityFilterState {
  q: string
  from: string
  to: string
  category: UserActivityCategoryFilter
  project: string
  group: UserActivityGroupMode
  page: number
  limit: number
}

export const DEFAULT_ACTIVITY_FILTERS: ActivityFilterState = {
  q: '',
  from: '',
  to: '',
  category: 'all',
  project: 'all',
  group: 'date',
  page: 1,
  limit: 25,
}

const dayKeyPattern = /^\d{4}-\d{2}-\d{2}$/
const groupValues: UserActivityGroupMode[] = ['date', 'project', 'category']
const categoryValues: UserActivityCategoryFilter[] = ['all', 'requests', 'approvals', 'inventory', 'projects', 'accounting', 'other']

function isRealDayKey(value: string): boolean {
  if (!dayKeyPattern.test(value)) {
    return false
  }
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function readDayKey(value: string | null): string {
  return value && isRealDayKey(value) ? value : ''
}

export function readActivityFilters(searchParams: URLSearchParams): ActivityFilterState {
  const group = searchParams.get('group')
  const category = searchParams.get('category')
  const page = Number(searchParams.get('page'))
  const limit = Number(searchParams.get('limit'))
  const project = searchParams.get('project') ?? ''

  return {
    q: (searchParams.get('q') ?? '').slice(0, 120),
    from: readDayKey(searchParams.get('from')),
    to: readDayKey(searchParams.get('to')),
    category: category && categoryValues.includes(category as UserActivityCategoryFilter)
      ? (category as UserActivityCategoryFilter)
      : 'all',
    project: /^(all|none|[A-Za-z0-9_-]+)$/.test(project) ? project : 'all',
    group: group && groupValues.includes(group as UserActivityGroupMode) ? (group as UserActivityGroupMode) : 'date',
    page: Number.isInteger(page) && page > 0 ? page : 1,
    limit: ACTIVITY_PAGE_SIZES.includes(limit as (typeof ACTIVITY_PAGE_SIZES)[number]) ? limit : DEFAULT_ACTIVITY_FILTERS.limit,
  }
}

export function writeActivityFilters(state: ActivityFilterState): URLSearchParams {
  const params = new URLSearchParams()
  if (state.q) params.set('q', state.q)
  if (state.from) params.set('from', state.from)
  if (state.to) params.set('to', state.to)
  if (state.category !== 'all') params.set('category', state.category)
  if (state.project !== 'all') params.set('project', state.project)
  if (state.group !== 'date') params.set('group', state.group)
  if (state.page > 1) params.set('page', String(state.page))
  if (state.limit !== DEFAULT_ACTIVITY_FILTERS.limit) params.set('limit', String(state.limit))
  return params
}

export function buildActivityQueryParams(state: ActivityFilterState): GetUserActivityParams {
  return {
    q: state.q || undefined,
    from: state.from || undefined,
    to: state.to || undefined,
    category: state.category,
    project: state.project,
    group: state.group,
    page: state.page,
    limit: state.limit,
  }
}

export function hasActiveActivityFilters(state: ActivityFilterState): boolean {
  return Boolean(state.q || state.from || state.to) || state.category !== 'all' || state.project !== 'all'
}

export function addDaysToDayKey(dayKey: string, days: number): string {
  const [year, month, day] = dayKey.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

export function qatarToday(): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: QATAR_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}

export interface ActivityRangePreset {
  id: 'all' | 'last7' | 'last30' | 'quarter' | 'custom'
  label: string
  from: string
  to: string
}

export function activityRangePresets(now = qatarToday()): ActivityRangePreset[] {
  const quarterMonth = Math.floor((Number(now.slice(5, 7)) - 1) / 3) * 3 + 1
  const quarterStart = `${now.slice(0, 4)}-${String(quarterMonth).padStart(2, '0')}-01`

  return [
    { id: 'all', label: 'Any date', from: '', to: '' },
    { id: 'last7', label: 'Last 7 days', from: addDaysToDayKey(now, -6), to: now },
    { id: 'last30', label: 'Last 30 days', from: addDaysToDayKey(now, -29), to: now },
    { id: 'quarter', label: 'This quarter', from: quarterStart, to: now },
    { id: 'custom', label: 'Custom range', from: '', to: '' },
  ]
}

export function matchedRangePreset(state: Pick<ActivityFilterState, 'from' | 'to'>): ActivityRangePreset['id'] {
  if (!state.from && !state.to) {
    return 'all'
  }

  const matched = activityRangePresets().find((preset) => preset.id !== 'all' && preset.id !== 'custom' && preset.from === state.from && preset.to === state.to)
  return matched?.id ?? 'custom'
}

export function activityRangeLabel(state: Pick<ActivityFilterState, 'from' | 'to'>): string {
  const presetId = matchedRangePreset(state)
  const preset = activityRangePresets().find((entry) => entry.id === presetId)
  if (presetId !== 'custom') {
    return preset?.label ?? 'Any date'
  }

  if (state.from && state.to) {
    return state.from === state.to ? formatDayKey(state.from) : `${formatDayKey(state.from)} – ${formatDayKey(state.to)}`
  }
  return state.from ? `From ${formatDayKey(state.from)}` : `Until ${formatDayKey(state.to)}`
}

export function projectFilterLabel(project: string, projectName?: string): string {
  if (project === 'all') return 'All projects'
  if (project === 'none') return 'No project'
  return projectName ?? 'Selected project'
}

export function getErrorStatus(error: unknown): number | null {
  if (axios.isAxiosError(error)) {
    return error.response?.status ?? null
  }
  return null
}
