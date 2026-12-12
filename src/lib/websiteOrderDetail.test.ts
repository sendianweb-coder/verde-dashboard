import assert from 'node:assert/strict'

import { getWebsiteOrderLineDiscount } from './websiteOrderDetail.ts'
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

console.log('Website order line discount arithmetic and currency precision passed')
