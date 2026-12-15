export function getStockHealth(availableQuantity: number, totalQuantity: number) {
  const ratio = totalQuantity > 0 ? availableQuantity / totalQuantity : 0
  return availableQuantity <= 0 ? 'outofstock' : ratio <= 0.2 ? 'critical' : ratio <= 0.4 ? 'low' : 'healthy'
}

export const stockHealthLabels = { outofstock: 'Out of Stock', critical: 'Critical', low: 'Low', healthy: 'In Stock' }
