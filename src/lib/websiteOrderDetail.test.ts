import assert from 'node:assert/strict'

import { filterWebsiteOrderExpandedItemKeys, getWebsiteOrderLineDiscount, getWebsiteOrderLineKey, validateWebsiteOrderExpandedItemKeys } from './websiteOrderDetail.ts'
import type { WebsiteOrderItem } from '../types/websiteOrder.ts'
import { formatWebsiteMoney } from './websiteOrders.ts'

assert.equal(getWebsiteOrderLineDiscount('150.00', '150.00'), '0.0000')
assert.equal(getWebsiteOrderLineDiscount('12.3000', '10.1250'), '2.1750')
assert.equal(getWebsiteOrderLineDiscount('10.00', '12.50'), '-2.5000')
assert.equal(getWebsiteOrderLineDiscount('-2.00', '-3.00'), '1.0000')
assert.equal(getWebsiteOrderLineDiscount('1.2345', '1.2000'), '0.0345')
assert.equal(getWebsiteOrderLineDiscount(null, '1.00'), null)
assert.equal(getWebsiteOrderLineDiscount('1.00', null), null)
assert.equal(getWebsiteOrderLineDiscount('invalid', '1.00'), null)
assert.equal(formatWebsiteMoney(getWebsiteOrderLineDiscount('3.1750', '3.1625'), 'QAR'), 'QAR 0.01')
assert.equal(formatWebsiteMoney(getWebsiteOrderLineDiscount('3.1750', '3.1625'), 'KWD'), 'KWD 0.013')
const orderItem = (id: number | null): WebsiteOrderItem => ({ id, productId: null, variationId: null, name: 'Plant', sku: null, quantity: 1, unitPrice: '2.00', subtotal: '2.00', subtotalTax: '0', total: '2.00', totalTax: '0', taxes: [] })
const lineItems = [orderItem(7), orderItem(null)]
assert.deepEqual(validateWebsiteOrderExpandedItemKeys(['id-7', 'id-7', 'missing']), ['id-7', 'missing'])
assert.deepEqual(filterWebsiteOrderExpandedItemKeys(['id-7', 'missing', getWebsiteOrderLineKey(lineItems[1], 1)], lineItems), ['id-7', 'index-1'])
assert.equal(validateWebsiteOrderExpandedItemKeys(['x'.repeat(257)]), null)

console.log('Website order details, expansion state, discount arithmetic, and currency precision passed')
