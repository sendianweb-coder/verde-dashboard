import type { StockMovement } from '../../types/product.ts'
import { isValidQuantity, subtractQuantities } from '../quantity.ts'

export type MovementFilter = 'all' | 'in' | 'out' | 'zero'

export function filterMovements(movements: StockMovement[], search: string, filter: MovementFilter) {
  const query = search.trim().toLowerCase()
  return movements.filter((movement) => {
    const matchesDirection = filter === 'all' || (filter === 'in' && movement.delta > 0) || (filter === 'out' && movement.delta < 0) || (filter === 'zero' && movement.delta === 0)
    return matchesDirection && [movement.type, movement.actor?.name, movement.requestReference, movement.referenceId, movement.note, movement.createdAt, String(movement.delta)]
      .some((value) => value?.toLowerCase().includes(query))
  })
}

export function movementsCsv(movements: StockMovement[]) {
  const textCell = (value: string | null | undefined) => {
    const text = value ?? ''
    // Spreadsheet apps must not interpret user-controlled notes or names as formulas.
    return `"${(/^[\s]*[=+\-@]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`
  }
  return ['Type,Actor,Delta,Reference,Note,Date', ...movements.map((movement) => [
    textCell(movement.type), textCell(movement.actor?.name), movement.delta,
    textCell(movement.requestReference ?? movement.referenceId), textCell(movement.note), textCell(movement.createdAt),
  ].join(','))].join('\r\n')
}

export function stockAdjustmentError(deltaText: string, note: string, total: number, reserved: number) {
  const delta = Number(deltaText)
  if (!deltaText.trim() || delta === 0 || !isValidQuantity(Math.abs(delta))) return 'Enter a non-zero quantity with up to 3 decimal places.'
  const nextTotal = subtractQuantities(total, -delta)
  if (!isValidQuantity(nextTotal)) return 'The resulting total must be between 0 and 2,147,483,647.'
  if (nextTotal < reserved) return 'The total cannot be lower than the reserved quantity.'
  if (!note.trim()) return 'Add a note explaining this adjustment.'
  return null
}

export function stockAllocation(total: number, reserved: number, available: number) {
  const consistent = Number.isFinite(total) && total > 0 && reserved >= 0 && available >= 0 && Math.abs(total - reserved - available) < 0.0005
  return consistent ? { availablePercent: available / total * 100, reservedPercent: reserved / total * 100 } : null
}
