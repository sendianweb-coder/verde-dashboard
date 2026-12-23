import type { InternalRequest, InternalRequestItem, InvoicePriceSource } from '@/types/request'

export interface DeliveryFinancialStatementLine {
  item: InternalRequestItem
  quantity: number | null
  returnedQuantity: number | null
  unitPrice: number | null
  priceSource: InvoicePriceSource | null
  grossValue: number | null
}

const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100

function parsePrice(priceValue: number | string | null | undefined) {
  const price = typeof priceValue === 'number' || typeof priceValue === 'string' && priceValue.trim() !== ''
    ? Number(priceValue)
    : Number.NaN
  return Number.isFinite(price) && price >= 0 ? price : null
}

export function calculateDeliveryFinancialStatement(request: InternalRequest) {
  const confirmed = request.status === 'PICKED_UP' || request.status === 'COMPLETED'
  const estimated = request.status === 'APPROVED'
  const invoiceItems = new Map((request.invoice?.items ?? []).map((entry) => [entry.requestItemId, entry]))
  const lines: DeliveryFinancialStatementLine[] = request.items.map((item) => {
    const invoiceItem = invoiceItems.get(item.id)
    const priceValue = estimated ? item.product.price : invoiceItem ? invoiceItem.unitPrice : item.product.price
    const unitPrice = parsePrice(priceValue)
    const priceSource: InvoicePriceSource | null = estimated
      ? unitPrice != null ? 'CURRENT_CATALOGUE' : null
      : invoiceItem?.priceSource ?? (unitPrice != null && !invoiceItem ? 'CURRENT_CATALOGUE' : null)

    if (estimated) {
      const approved = item.approvedQuantity
      const quantity = typeof approved === 'number' && Number.isFinite(approved) && approved >= 0 ? approved : null
      // Zero approved units value zero even when the catalogue price is missing.
      const grossValue = quantity == null
        ? null
        : quantity === 0 ? 0 : unitPrice != null ? roundMoney(quantity * unitPrice) : null
      return { item, quantity, returnedQuantity: null, unitPrice, priceSource, grossValue }
    }

    const fulfilled = item.fulfilledQuantity
    const quantity = confirmed && fulfilled != null && Number.isFinite(fulfilled) && fulfilled >= 0 ? fulfilled : null
    const grossValue = quantity != null && unitPrice != null ? roundMoney(quantity * unitPrice) : null

    return {
      item,
      quantity,
      returnedQuantity: confirmed ? item.returnedQuantity : null,
      unitPrice,
      priceSource,
      grossValue,
    }
  })
  const total = lines.length > 0 && lines.every((line) => line.grossValue != null)
    ? roundMoney(lines.reduce((sum, line) => sum + (line.grossValue ?? 0), 0))
    : null

  return { confirmed, estimated, lines, total }
}
