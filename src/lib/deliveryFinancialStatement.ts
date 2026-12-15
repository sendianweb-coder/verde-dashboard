import type { InternalRequest, InternalRequestItem, InvoicePriceSource } from '@/types/request'

export interface DeliveryFinancialStatementLine {
  item: InternalRequestItem
  quantity: number | null
  returnedQuantity: number | null
  unitPrice: number | null
  priceSource: InvoicePriceSource | null
  grossValue: number | null
}

export function calculateDeliveryFinancialStatement(request: InternalRequest) {
  const confirmed = request.status === 'PICKED_UP' || request.status === 'COMPLETED'
  const invoiceItems = new Map((request.invoice?.items ?? []).map((entry) => [entry.requestItemId, entry]))
  const lines: DeliveryFinancialStatementLine[] = request.items.map((item) => {
    const invoiceItem = invoiceItems.get(item.id)
    const priceValue = invoiceItem ? invoiceItem.unitPrice : item.product.price
    const unitPrice = typeof priceValue === 'number' || typeof priceValue === 'string' && priceValue.trim() !== ''
      ? Number(priceValue)
      : Number.NaN
    const validPrice = Number.isFinite(unitPrice) && unitPrice >= 0
    const fulfilled = item.fulfilledQuantity
    const quantity = confirmed && fulfilled != null && Number.isFinite(fulfilled) && fulfilled >= 0 ? fulfilled : null
    const grossValue = quantity != null && validPrice
      ? Math.round((quantity * unitPrice + Number.EPSILON) * 100) / 100
      : null

    return {
      item,
      quantity,
      returnedQuantity: confirmed ? item.returnedQuantity : null,
      unitPrice: validPrice ? unitPrice : null,
      priceSource: invoiceItem?.priceSource ?? (validPrice && !invoiceItem ? 'CURRENT_CATALOGUE' : null),
      grossValue,
    }
  })
  const total = lines.length > 0 && lines.every((line) => line.grossValue != null)
    ? Math.round((lines.reduce((sum, line) => sum + (line.grossValue ?? 0), 0) + Number.EPSILON) * 100) / 100
    : null

  return { confirmed, lines, total }
}
