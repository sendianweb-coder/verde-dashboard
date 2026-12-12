import { parseDecimalScaled, sumDecimals } from './accountsDecimal.ts'

export function getWebsiteOrderLineDiscount(subtotal: string | null, total: string | null): string | null {
  if (parseDecimalScaled(subtotal) === null || parseDecimalScaled(total) === null || subtotal === null || total === null) return null

  const normalizedTotal = total.trim()
  return sumDecimals([subtotal, normalizedTotal.startsWith('-') ? normalizedTotal.slice(1) : `-${normalizedTotal}`])
}
