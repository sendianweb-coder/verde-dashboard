import type { RequestStatus } from '@/types/request'
import type { OrderStatus } from '@/types/order'
import type { InvoiceStatus } from '@/types/accounts'
import type { Project } from '@/types/project'

export type ProjectTransferKind = 'WAREHOUSE_TO_PROJECT' | 'PROJECT_TO_WAREHOUSE' | 'PROJECT_TO_PROJECT' | 'OPENING'
export type ProjectActivityKind = ProjectTransferKind | 'INTERNAL_USE' | 'RETURN' | 'CUSTOMER_ORDER'

export interface ProjectHubCapabilities {
  canViewFinancials: boolean
  canTransfer: boolean
  canInitialize: boolean
  canReconcile: boolean
  canManageProject: boolean
}

export interface ProjectHubRequestCounts {
  requests: number
  byStatus: Record<RequestStatus, number>
  orders: number
  issuedProducts: number
}

export interface ProjectHubOverview {
  project: Project
  counts: ProjectHubRequestCounts
  accountingEnabled: boolean
  capabilities: ProjectHubCapabilities
}

export interface ProjectPageQuery {
  limit?: number
  offset?: number
  search?: string
  type?: ProjectActivityKind
  status?: RequestStatus | OrderStatus
  from?: string
  to?: string
}

export interface ProjectProductRow {
  productId: string
  productName: string
  sku: string
  requestedQuantity: number
  approvedQuantity: number
  pickedUpQuantity: number
  returnedQuantity: number
  transferInQuantity: number
  transferOutQuantity: number
  openingQuantity: number
  orderedQuantity: number
  netIssuedQuantity: number
  currentTotalQuantity: number
  currentReservedQuantity: number
  currentAvailableQuantity: number
}

export interface ProjectActivityRow {
  eventId: string
  productId: string
  productName: string
  sku: string
  kind: ProjectActivityKind
  eventDate: string
  note: string | null
  transferId: string | null
  requestId: string | null
  orderId: string | null
  fromProjectId: string | null
  toProjectId: string | null
  fromProjectName: string | null
  toProjectName: string | null
  actorName: string | null
  approvedByName: string | null
  /** Staff member whose work order requested the items; null when unlinked or an order record. */
  requestedByName: string | null
  quantity: number
}

export interface ProjectRequestRow {
  id: string
  publicId: number
  status: RequestStatus
  createdAt: string
  requester: { name: string }
  items: Array<{ id: string; productId: string; quantity: number; approvedQuantity: number | null; fulfilledQuantity: number; returnedQuantity: number; product: { name: string; sku: string } }>
}

export interface ProjectOrderRow {
  id: string
  publicId: number
  status: OrderStatus
  createdAt: string
  items: Array<{ id: string; productId: string; quantity: number; product: { name: string; sku: string } }>
}

export interface ProjectCostCoverage {
  knownAmount: string
  openingKnownAmount: string
  soldCostKnownAmount: string
  missingCostCount: number
  missingPostingCount: number
  complete: boolean
}

export interface ProjectProductCostRow extends ProjectCostCoverage {
  productId: string
  productName: string
  sku: string
}

export interface ProjectMaterialCost extends ProjectCostCoverage {
  currency: string
}

export interface ProjectFinancials {
  materialCost: ProjectMaterialCost
  invoices: Array<{ currency: string; count: number; totalAmount: string; paidAmount: string; balanceDue: string }>
  scope: string
}

export interface CreateProjectOpeningPayload {
  operationKey: string
  note: string
  items: Array<{ productId: string; quantity: number; requestItemId?: string; unitCost?: string; journalEntryId?: string }>
}

export interface CreateProjectTransferPayload {
  operationKey: string
  fromProjectId?: string
  toProjectId?: string
  note: string
  correctionOfId?: string
  items: Array<{ productId: string; quantity: number; requestItemId?: string }>
}

export interface ReconcileLotValuationPayload {
  /** Either the lot id or the lot origin transfer item id (activity row eventId) must identify the lot. */
  lotId?: string
  originItemId?: string
  unitCost: string
  journalEntryId: string
  evidence: string
}

export interface ProjectTransferRow {
  id: string
  kind: ProjectTransferKind
  fromProjectId: string | null
  toProjectId: string | null
  actorId: string
  note: string
  occurredAt: string
  correctionOfId: string | null
  items: Array<{ id: string; productId: string; quantity: number; requestItemId: string | null }>
}

export interface ProjectFinanceInvoice {
  id: string
  publicId: number
  numberYear: number
  status: InvoiceStatus
  issueDate: string | null
  dueDate: string | null
  currency: string
  totalAmount: string
  paidAmount: string
  balanceDue: string
  payments?: Array<{ id: string; publicId: number; numberYear: number; amount: string; paymentDate: string; method: string; status: string }>
}
