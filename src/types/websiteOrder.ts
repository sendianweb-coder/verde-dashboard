export type WebsiteOrderStatus = 'pending' | 'on-hold' | 'processing' | 'completed' | 'cancelled'

export interface WebsiteOrderAddress {
  firstName: string | null
  lastName: string | null
  company: string | null
  address1: string | null
  address2: string | null
  city: string | null
  state: string | null
  postcode: string | null
  country: string | null
  email: string | null
  phone: string | null
}

export interface WebsiteOrderSummary {
  id: number
  number: string
  status: string
  customer: { id: number; name: string | null; email: string | null; phone: string | null }
  currency: string
  itemCount: number
  totals: {
    discountTotal: string | null
    discountTax: string | null
    shippingTotal: string | null
    shippingTax: string | null
    cartTax: string | null
    totalTax: string | null
    total: string
  }
  payment: { methodId: string | null; methodTitle: string | null; transactionReference: string | null }
  dateCreated: string | null
  dateModified: string | null
  datePaid: string | null
  dateCompleted: string | null
  sync: { status: string; lastSyncedAt: string; upstreamModifiedAt: string | null; error: string | null }
}

interface LineTax {
  id: number | null
  total: string | null
  subtotal: string | null
}

export interface WebsiteOrderItem {
  id: number | null
  productId: number | null
  variationId: number | null
  name: string
  sku: string | null
  quantity: number | null
  unitPrice: string | null
  subtotal: string | null
  subtotalTax: string | null
  total: string | null
  totalTax: string | null
  taxes: LineTax[]
  images?: Array<{ url: string; altText: string | null }>
}

export interface WebsiteOrderDetail extends WebsiteOrderSummary {
  customerNote: string | null
  billing: WebsiteOrderAddress
  shipping: WebsiteOrderAddress
  lineItems: WebsiteOrderItem[]
  taxLines: Array<{ id: number | null; rateId: number | null; code: string | null; title: string | null; total: string | null; shippingTotal: string | null; compound: boolean | null }>
  shippingLines: Array<{ methodId: string | null; methodTitle: string | null; total: string | null; totalTax: string | null; taxes: LineTax[] }>
  feeLines: Array<{ name: string; taxClass: string | null; taxStatus: string | null; total: string | null; totalTax: string | null; taxes: LineTax[] }>
  couponLines: Array<{ code: string; discount: string | null; discountTax: string | null }>
}

export interface WebsiteOrdersParams {
  offset: number
  limit: number
  search?: string
  status?: string
}

export interface WebsiteOrdersResult {
  success: true
  data: WebsiteOrderSummary[]
  pagination: { total: number; offset: number; limit: number }
}

export interface WebsiteOrderImportResult {
  page: number
  limit: number
  importedCount: number
  createdCount: number
  updatedCount: number
  unchangedCount: number
  totalOrders: number
  totalPages: number
  nextPage: number | null
}
