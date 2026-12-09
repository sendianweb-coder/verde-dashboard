import type { ProductDecimal } from '@/types/product'

/** Format Product.price without substituting sale, regular or cost prices. */
export function formatProductPrice(value: ProductDecimal | null | undefined): string {
  if (value === null || value === undefined || String(value).trim() === '') {
    return 'Not set'
  }

  const price = Number(value)
  return Number.isFinite(price) ? `QAR ${price.toFixed(2)}` : 'Not set'
}
