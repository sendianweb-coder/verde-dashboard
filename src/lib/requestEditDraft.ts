import type { InternalRequest, RequestStatus } from '@/types/request'

export type RequestItemsBaseline = {
  status: RequestStatus
  items: Array<{
    id: string
    productId: string
    quantity: number
    approvedQuantity: number | null
    fulfilledQuantity: number
    returnedQuantity: number
    itemStatus: string | null
    issueReason: string | null
    issueComment: string | null
  }>
}

export function createRequestItemsBaseline(request: Pick<InternalRequest, 'status' | 'items'>): RequestItemsBaseline {
  return {
    status: request.status,
    items: request.items.map((item) => ({
      id: item.id,
      productId: item.product.id,
      quantity: item.quantity,
      approvedQuantity: item.approvedQuantity ?? null,
      fulfilledQuantity: item.fulfilledQuantity ?? 0,
      returnedQuantity: item.returnedQuantity,
      itemStatus: item.itemStatus ?? null,
      issueReason: item.issueReason ?? null,
      issueComment: item.issueComment ?? null,
    })).sort((left, right) => left.id.localeCompare(right.id)),
  }
}

const requestStatuses: RequestStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'PICKED_UP', 'COMPLETED', 'CANCELED']

export function validateRequestItemsBaseline(value: unknown): RequestItemsBaseline | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const baseline = value as Partial<RequestItemsBaseline>
  if (!requestStatuses.includes(baseline.status as RequestStatus) || !Array.isArray(baseline.items)) return null
  if (baseline.items.some((item) => !item || typeof item.id !== 'string' || typeof item.productId !== 'string' || typeof item.quantity !== 'number' || !Number.isFinite(item.quantity) || (item.approvedQuantity !== null && (typeof item.approvedQuantity !== 'number' || !Number.isFinite(item.approvedQuantity))) || typeof item.fulfilledQuantity !== 'number' || !Number.isFinite(item.fulfilledQuantity) || typeof item.returnedQuantity !== 'number' || !Number.isFinite(item.returnedQuantity) || (item.itemStatus !== null && typeof item.itemStatus !== 'string') || (item.issueReason !== null && typeof item.issueReason !== 'string') || (item.issueComment !== null && typeof item.issueComment !== 'string'))) return null
  return baseline as RequestItemsBaseline
}

export type RequestItemDecisionValue = { approvedQuantity: number; status: 'APPROVED' | 'REJECTED'; reason: string; comment: string }
export type RequestItemDecisionDraft = { baseline: RequestItemsBaseline | null; values: Record<string, RequestItemDecisionValue> }

export function validateRequestItemDecisionDraft(value: unknown): RequestItemDecisionDraft | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as Partial<RequestItemDecisionDraft>
  if (!candidate.values || typeof candidate.values !== 'object' || Array.isArray(candidate.values) || (candidate.baseline !== null && !validateRequestItemsBaseline(candidate.baseline))) return null
  if (Object.values(candidate.values).some((item) => !item || typeof item.approvedQuantity !== 'number' || !Number.isFinite(item.approvedQuantity) || !['APPROVED', 'REJECTED'].includes(item.status) || typeof item.reason !== 'string' || typeof item.comment !== 'string')) return null
  return candidate as RequestItemDecisionDraft
}

export function hasRequestItemsBaselineConflict(baseline: RequestItemsBaseline | null, request: Pick<InternalRequest, 'status' | 'items'>): boolean {
  return baseline !== null && JSON.stringify(baseline) !== JSON.stringify(createRequestItemsBaseline(request))
}
