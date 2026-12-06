import assert from 'node:assert/strict'

import { createProductSchema, createRequestSchema, stockAdjustmentSchema } from './validators.ts'
import { clampRequestQuantity, isValidQuantity, subtractQuantities } from './quantity.ts'

const product = {
  name: 'Fractional stock', sku: 'FRACTIONAL', categoryId: 'category', regularPrice: 1, costPrice: null,
  totalQuantity: 0.5, unitOfMeasure: 'kg', imageUrl: '', images: [], substituteProductIds: [], latinName: '', potSize: '', height: '',
  colorType: '', variety: '', grade: '', supplierName: '', published: true, featured: false, catalogVisibility: 'visible' as const,
}
assert.equal(createProductSchema.parse(product).totalQuantity, 0.5)
assert.equal(createProductSchema.parse({ ...product, totalQuantity: 0.001 }).totalQuantity, 0.001)
assert.equal(createRequestSchema.parse({ projectId: 'project', items: [{ productId: 'product', quantity: 0.5 }] }).items[0].quantity, 0.5)
assert.equal(stockAdjustmentSchema.parse({ delta: -0.1 }).delta, -0.1)
assert.throws(() => createRequestSchema.parse({ projectId: 'project', items: [{ productId: 'product', quantity: 0.0001 }] }))
assert.throws(() => createRequestSchema.parse({ projectId: 'project', items: [{ productId: 'product', quantity: Number.NaN }] }))

assert.equal(clampRequestQuantity(0.5, 0.5), 0.5)
assert.equal(clampRequestQuantity(1, 0.001), 0.001)
assert.equal(subtractQuantities(0.3, 0.1), 0.2)
assert.equal(subtractQuantities(0.3, 0.3), 0)
for (const value of [0, 0.001, 0.5, 2.5, 2147483647]) assert.equal(isValidQuantity(value), true)
for (const value of [-0.001, 0.0001, 1.0001, Number.NaN, Infinity, 2147483648]) assert.equal(isValidQuantity(value), false)

console.log('frontend quantity regression checks passed')
