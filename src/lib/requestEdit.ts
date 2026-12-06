import type { InternalRequestItem, RequestStatus } from '../types/request.ts'

export type RequestItemsEditMode = 'requester' | 'staff'
export type RequestItemsEditOutcome = 'KEEPS_PENDING' | 'KEEPS_APPROVED' | 'REOPENS_FOR_APPROVAL'

const EDITABLE_STATUSES: readonly RequestStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELED']

export const canEditRequestItems = (status: RequestStatus) => EDITABLE_STATUSES.includes(status)

// Rejected and canceled requests released their reservations, so there is none to credit back.
const holdsReservations = (status: RequestStatus) => status === 'PENDING' || status === 'APPROVED'

export const reservedQuantityForItem = (
  status: RequestStatus,
  item: Pick<InternalRequestItem, 'quantity' | 'approvedQuantity'>,
) => {
  if (!holdsReservations(status)) return 0
  return status === 'PENDING' ? item.quantity : item.approvedQuantity ?? item.quantity
}

export const resolveRequestItemsEditOutcome = (
  status: RequestStatus,
  mode: RequestItemsEditMode,
): RequestItemsEditOutcome => {
  if (status === 'PENDING') return 'KEEPS_PENDING'
  if (status === 'APPROVED') return mode === 'staff' ? 'KEEPS_APPROVED' : 'REOPENS_FOR_APPROVAL'
  return 'REOPENS_FOR_APPROVAL'
}

export const requestItemsEditDescription: Record<RequestItemsEditOutcome, string> = {
  KEEPS_PENDING: 'Saving adjusts the reserved stock but keeps this request Pending. A store keeper must approve it before pickup.',
  KEEPS_APPROVED: 'Saving keeps this request approved. Every line is approved at the quantity shown and stock reservations are adjusted.',
  REOPENS_FOR_APPROVAL: 'Saving reserves the new quantities and returns this request to Pending. A store keeper must approve it again before pickup.',
}

export const requestItemsEditSuccessMessage: Record<RequestItemsEditOutcome, string> = {
  KEEPS_PENDING: 'Request items updated.',
  KEEPS_APPROVED: 'Request items updated.',
  REOPENS_FOR_APPROVAL: 'Request items updated. Store keeper approval is required again.',
}
