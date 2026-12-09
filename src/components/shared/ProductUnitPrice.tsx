import { formatProductPrice } from '@/lib/productPrice'
import { cn } from '@/lib/utils'
import type { ProductDecimal } from '@/types/product'

export function ProductUnitPrice({ price, className }: { price: ProductDecimal | null | undefined; className?: string }) {
  return (
    <dl className={cn('min-w-0', className)}>
      <dt className="text-xs text-text-secondary">Unit price (QAR)</dt>
      <dd className="mt-1 whitespace-nowrap text-sm font-semibold tabular-nums text-text-primary">{formatProductPrice(price)}</dd>
    </dl>
  )
}
