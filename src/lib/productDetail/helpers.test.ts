import assert from 'node:assert/strict'
import type { StockMovement } from '../../types/product.ts'
import { filterMovements, movementsCsv, stockAdjustmentError, stockAllocation } from './helpers.ts'

const movements: StockMovement[] = [
  { id: '1', productId: 'p', type: 'ADJUSTMENT', delta: 0.1, referenceId: null, requestReference: null, note: 'Stock, "count"\ncorrected', actor: { id: 'a', name: '=SUM(A1)' }, createdAt: '2026-06-01T00:00:00Z' },
  { id: '2', productId: 'p', type: 'INTERNAL_USE', delta: -0.001, referenceId: 'internal', requestReference: 'REQ-42', note: null, actor: null, createdAt: '2026-06-02T00:00:00Z' },
  { id: '3', productId: 'p', type: 'ADJUSTMENT', delta: 0, referenceId: null, requestReference: null, note: null, actor: null, createdAt: '2026-06-03T00:00:00Z' },
]
assert.deepEqual(filterMovements(movements, ' req-42 ', 'all').map((row) => row.id), ['2'])
assert.deepEqual(filterMovements(movements, 'count', 'in').map((row) => row.id), ['1'])
assert.equal(filterMovements(movements, '', 'out').length, 1)
assert.equal(filterMovements(movements, '', 'zero').length, 1)
assert.equal(filterMovements(movements, 'missing', 'all').length, 0)
assert.equal(filterMovements(movements, '', 'all').length, 3)
const csv = movementsCsv(movements)
assert.ok(csv.includes('"\'=SUM(A1)"'))
assert.ok(csv.includes('"Stock, ""count""\ncorrected"'))
assert.ok(csv.includes(',-0.001,"REQ-42","",'))
assert.equal(movementsCsv([]), 'Type,Actor,Delta,Reference,Note,Date')
assert.equal(stockAdjustmentError('-0.1', 'Count corrected', 0.3, 0.2), null)
assert.equal(stockAdjustmentError('0.001', 'Count corrected', 0, 0), null)
for (const value of ['', ' ', '0', 'NaN', 'Infinity', '0.0001', '2147483648']) assert.ok(stockAdjustmentError(value, 'note', 1, 0), value)
assert.ok(stockAdjustmentError('-0.2', 'note', 0.3, 0.2))
assert.ok(stockAdjustmentError('-1.001', 'note', 1, 0))
assert.ok(stockAdjustmentError('1', ' ', 1, 0))
assert.ok(stockAdjustmentError('1', 'note', 2147483647, 0))
assert.deepEqual(stockAllocation(4, 1, 3), { availablePercent: 75, reservedPercent: 25 })
assert.deepEqual(stockAllocation(0.3, 0.1, 0.2), { availablePercent: 0.2 / 0.3 * 100, reservedPercent: 0.1 / 0.3 * 100 })
for (const values of [[0, 0, 0], [1, 2, -1], [5, 1, 1], [Infinity, 0, 1]]) assert.equal(stockAllocation(...values as [number, number, number]), null)
console.log('Product detail helper checks passed')
