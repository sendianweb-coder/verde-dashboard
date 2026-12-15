import type { WebsiteOrderItem } from '@/types/websiteOrder'
import { parseDecimalScaled, sumDecimals } from './accountsDecimal.ts'

export function getWebsiteOrderLineKey(item: WebsiteOrderItem, index: number): string {
  return item.id === null ? `index-${index}` : `id-${item.id}`
}

export function validateWebsiteOrderExpandedItemKeys(value: unknown): string[] | null {
  return Array.isArray(value) && value.length <= 1000 && value.every((key) => typeof key === 'string' && key.length <= 256) ? [...new Set(value)] : null
}

export function filterWebsiteOrderExpandedItemKeys(keys: readonly string[], lineItems: readonly WebsiteOrderItem[]): string[] {
  const available = new Set(lineItems.map(getWebsiteOrderLineKey))
  return keys.filter((key) => available.has(key))
}

export function getWebsiteOrderLineDiscount(subtotal: string | null, total: string | null): string | null {
  if (parseDecimalScaled(subtotal) === null || parseDecimalScaled(total) === null || subtotal === null || total === null) return null

  const normalizedTotal = total.trim()
  return sumDecimals([subtotal, normalizedTotal.startsWith('-') ? normalizedTotal.slice(1) : `-${normalizedTotal}`])
}
