// Run with: node src/lib/accountsDecimal.test.ts
// Node 22+ strips types natively; no build step or test runner needed.
import assert from 'node:assert/strict'

import { decimalsEqual, formatDecimal, formatMoney, isValidAmount, parseDecimalScaled, sumDecimals } from './accountsDecimal.ts'

// Exact parsing (no float drift)
assert.equal(parseDecimalScaled('54'), 540000n)
assert.equal(parseDecimalScaled('54.00005'), 540000n)
assert.equal(parseDecimalScaled('54.00015'), 540001n)
assert.equal(parseDecimalScaled('-12.5'), -125000n)
assert.equal(parseDecimalScaled('abc'), null)
assert.equal(parseDecimalScaled(''), null)

// Equality uses scaled integers
assert.equal(decimalsEqual('5000.0000', '5000'), true)
assert.equal(decimalsEqual('0.1', '0.1000'), true)
assert.equal(decimalsEqual('0.1', '0.1001'), false)
assert.equal(decimalsEqual('abc', '1'), false)

// Summation stays exact for values that break float math
assert.equal(sumDecimals(['0.1', '0.2']), '0.3000')
assert.equal(sumDecimals(['999999999999.9999', '0.0001']), '1000000000000.0000')
assert.equal(sumDecimals(['100.5', '-100.5']), '0.0000')
assert.equal(sumDecimals(['1', null, undefined]), '1.0000')

// Display formatting groups thousands and never round-trips through float
assert.equal(formatDecimal('1234567.891'), '1,234,567.89')
assert.equal(formatDecimal('0'), '0.00')
assert.equal(formatDecimal(null), '—')
assert.equal(formatDecimal('999999999999.9999'), '1,000,000,000,000.00')
assert.equal(formatMoney('1234.5', 'USD'), '1,234.50 USD')
assert.equal(formatMoney(undefined, 'USD'), '—')

// Amount validation
assert.equal(isValidAmount('0'), true)
assert.equal(isValidAmount('0', false), false)
assert.equal(isValidAmount('12.3456'), true)
assert.equal(isValidAmount('12.34567'), false)
assert.equal(isValidAmount('-5'), false)
assert.equal(isValidAmount('1e3'), false)

// Journal gating: balanced totals must match exactly
const debit = sumDecimals(['100.10', '200.20'])
const credit = sumDecimals(['300.30'])
assert.equal(decimalsEqual(debit, credit), true)
assert.equal(decimalsEqual(debit, sumDecimals(['300.31'])), false)

console.log('accountsDecimal checks passed')
