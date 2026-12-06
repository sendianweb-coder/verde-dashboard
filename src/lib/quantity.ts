export const MIN_QUANTITY = 0.001
export const MAX_QUANTITY = 2147483647

export const hasQuantityScale = (value: number) => Number.isFinite(value) && Number(value.toFixed(3)) === value
export const isValidQuantity = (value: number) => hasQuantityScale(value) && value >= 0 && value <= MAX_QUANTITY

export function clampRequestQuantity(quantity: number, availableQuantity?: number) {
  const minimum = Math.max(MIN_QUANTITY, Number.isFinite(quantity) ? quantity : 1)
  return typeof availableQuantity === 'number' && availableQuantity >= MIN_QUANTITY
    ? Math.min(minimum, availableQuantity, MAX_QUANTITY)
    : Math.min(minimum, MAX_QUANTITY)
}

// Arithmetic on validated quantities must not leak binary floating-point tails back into inputs.
export const subtractQuantities = (total: number, used: number) => Number((total - used).toFixed(3))
