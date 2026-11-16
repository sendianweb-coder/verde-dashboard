import type { ProjectActivityKind } from '@/types/projectHub'
import type { RequestStatus } from '@/types/request'
import type { OrderStatus } from '@/types/order'
import type { InvoiceStatus } from '@/types/accounts'

/** Plain movement wording: what happened to the stock, in everyday words. */
export const ACTIVITY_LABELS: Record<ProjectActivityKind, string> = {
  WAREHOUSE_TO_PROJECT: 'Received from warehouse',
  PROJECT_TO_WAREHOUSE: 'Returned to warehouse',
  PROJECT_TO_PROJECT: 'Site transfer',
  OPENING: 'Count recorded',
  INTERNAL_USE: 'Picked up from warehouse',
  RETURN: 'Returned to warehouse',
  CUSTOMER_ORDER: 'Order record',
}

/** Directions are relative to the project viewing them. */
export function activityDirectionLabel(kind: ProjectActivityKind, isSource: boolean): string {
  const label = ACTIVITY_LABELS[kind]
  if (kind === 'PROJECT_TO_PROJECT') return isSource ? 'Sent to another site' : 'Received from another site'
  if (kind === 'RETURN' && !isSource) return 'Customer order return'
  return label
}

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  PICKED_UP: 'Picked up',
  COMPLETED: 'Completed',
  CANCELED: 'Canceled',
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: 'Pending',
  PROCESSING: 'Processing',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
}

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  DRAFT: 'Draft',
  ISSUED: 'Issued',
  PARTIALLY_PAID: 'Partially paid',
  PAID: 'Paid',
  OVERDUE: 'Overdue',
  VOID: 'Void',
}

/** Net issued never claims onsite consumption or custody: it is a tracked flow total. */
export const NET_ISSUED = 'Net issued (picked up + site transfers in − returns − site transfers out)'
