import type { InternalRequest } from '@/types/request'

export type RequestReturnBaseline = {
  status: string
  items: Array<{ id: string; fulfilledQuantity: number; returnedQuantity: number }>
}
export type RequestReturnDraft = { baseline: RequestReturnBaseline | null; quantities: Record<string, number> }

export function createRequestReturnBaseline(request: Pick<InternalRequest, 'status' | 'items'>): RequestReturnBaseline {
  return {
    status: request.status,
    items: request.items
      .map((item) => ({ id: item.id, fulfilledQuantity: item.fulfilledQuantity ?? 0, returnedQuantity: item.returnedQuantity }))
      .sort((left, right) => left.id.localeCompare(right.id)),
  }
}

export function validateRequestReturnDraft(value: unknown): RequestReturnDraft | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as Partial<RequestReturnDraft>
  if (Object.keys(candidate).some((key) => !['baseline', 'quantities'].includes(key)) || !candidate.quantities || typeof candidate.quantities !== 'object' || Array.isArray(candidate.quantities)) return null
  const quantities = candidate.quantities as Record<string, unknown>
  if (Object.values(quantities).some((quantity) => typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity < 0)) return null
  if (candidate.baseline === null) return Object.values(quantities).every((quantity) => quantity === 0) ? candidate as RequestReturnDraft : null
  const baseline = candidate.baseline as RequestReturnBaseline | undefined
  if (!baseline || typeof baseline !== 'object' || Object.keys(baseline).some((key) => !['status', 'items'].includes(key)) || typeof baseline.status !== 'string' || !Array.isArray(baseline.items)) return null
  if (baseline.items.some((item) => !item || typeof item.id !== 'string' || typeof item.fulfilledQuantity !== 'number' || !Number.isFinite(item.fulfilledQuantity) || item.fulfilledQuantity < 0 || typeof item.returnedQuantity !== 'number' || !Number.isFinite(item.returnedQuantity) || item.returnedQuantity < 0)) return null
  return candidate as RequestReturnDraft
}

export function hasRequestReturnBaselineConflict(draft: RequestReturnDraft, request: Pick<InternalRequest, 'status' | 'items'>): boolean {
  if (!draft.baseline) return false
  return JSON.stringify(draft.baseline) !== JSON.stringify(createRequestReturnBaseline(request))
}
