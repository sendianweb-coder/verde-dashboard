import type { WebsiteOrderImportResult, WebsiteOrderSummary, WebsiteOrderStatus } from '../types/websiteOrder'
import { formatDecimal } from './accountsDecimal.ts'

export const fulfillmentStatuses: Array<{ value: WebsiteOrderStatus; label: string }> = [
  { value: 'pending', label: 'Pending payment' },
  { value: 'on-hold', label: 'On hold' },
  { value: 'processing', label: 'Processing' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
]

export function websiteOrderStatusLabel(status: string): string {
  return fulfillmentStatuses.find((option) => option.value === status)?.label
    ?? ({ refunded: 'Refunded', failed: 'Failed', 'checkout-draft': 'Checkout draft' }[status])
    ?? status.replace(/[-_]/g, ' ')
}

export function websitePaymentLabel(order: Pick<WebsiteOrderSummary, 'status' | 'datePaid'>): string {
  if (order.status === 'refunded') return 'Refunded on website'
  return order.datePaid ? 'Paid date recorded' : 'Payment not confirmed'
}

export function formatWebsiteMoney(value: string | null | undefined, currency: string): string {
  let digits = 2
  try {
    digits = new Intl.NumberFormat('en-US', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2
  } catch { /* Preserve the source currency code even if it is not recognized by Intl. */ }
  const formatted = formatDecimal(value, digits)
  return formatted === '—' ? formatted : `${currency} ${formatted}`
}

export function formatWebsiteDate(value: string | null, includeTime = false): string {
  if (!value || Number.isNaN(new Date(value).getTime())) return 'Not recorded'
  return new Intl.DateTimeFormat('en-GB', {
    month: 'short', day: 'numeric', year: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' } as const : {}),
    timeZone: 'Asia/Qatar',
  }).format(new Date(value))
}

export async function importWebsiteHistory(
  importPage: (page: number) => Promise<WebsiteOrderImportResult>,
  onProgress: (result: WebsiteOrderImportResult) => void,
  shouldStop: () => boolean,
  startPage = 1,
): Promise<void> {
  let page: number | null = startPage
  while (page !== null && !shouldStop()) {
    const result = await importPage(page)
    if (result.page !== page || (result.nextPage !== null && (result.nextPage !== page + 1 || result.nextPage > result.totalPages))) {
      throw new Error('The website returned invalid import pagination. Refresh and try again.')
    }
    onProgress(result)
    page = result.nextPage
  }
}
