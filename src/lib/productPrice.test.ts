import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { formatProductPrice } from './productPrice.ts'

assert.equal(formatProductPrice(99), 'QAR 99.00')
assert.equal(formatProductPrice('12.50'), 'QAR 12.50')
assert.equal(formatProductPrice(0), 'QAR 0.00')
for (const price of [null, undefined, '', ' ', 'invalid', Infinity]) assert.equal(formatProductPrice(price), 'Not set')
const component = readFileSync(new URL('../components/shared/ProductUnitPrice.tsx', import.meta.url), 'utf8')
assert.match(component, /Unit price \(QAR\)/)
assert.match(component, /formatProductPrice\(price\)/)
assert.doesNotMatch(component, /salePrice|regularPrice|costPrice/)
console.log('Unit price formatting, empty values and clear labeling checks passed')
