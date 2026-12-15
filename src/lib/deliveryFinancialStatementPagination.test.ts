import assert from 'node:assert/strict'
import { statementBlockFits } from './deliveryFinancialStatementPagination.ts'

assert.equal(statementBlockFits(999, 1000), true)
assert.equal(statementBlockFits(1000, 1000), true, 'a bottom-aligned footer fits exactly')
assert.equal(statementBlockFits(1000.25, 1000), true, 'allow fractional layout rounding')
assert.equal(statementBlockFits(1001, 1000), false)
assert.equal(statementBlockFits(1100, 1000), false, 'oversized blocks must not overlap the page edge')
console.log('deliveryFinancialStatementPagination tests passed')
