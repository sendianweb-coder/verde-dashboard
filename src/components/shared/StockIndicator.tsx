import { cn } from '@/lib/utils'
import { getStockHealth, stockHealthLabels } from '@/lib/stockHealth'

interface StockIndicatorProps {
  availableQuantity: number
  totalQuantity: number
}

export function StockIndicator({ availableQuantity, totalQuantity }: StockIndicatorProps) {
  const health = getStockHealth(availableQuantity, totalQuantity)
  const className = health === 'healthy' ? 'bg-completed-bg text-completed-text' : health === 'low' ? 'bg-pending-bg text-pending-text' : 'bg-rejected-bg text-rejected-text'

  return <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium', className)}>{stockHealthLabels[health]}</span>
}
