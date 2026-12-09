import assert from 'node:assert/strict'

import { formatWebsiteDate, formatWebsiteMoney, importWebsiteHistory, websiteOrderStatusLabel, websitePaymentLabel } from './websiteOrders.ts'
import type { WebsiteOrderImportResult } from '../types/websiteOrder.ts'

assert.equal(formatWebsiteMoney('1234.50', 'QAR'), 'QAR 1,234.50')
assert.equal(formatWebsiteMoney('1.234', 'KWD'), 'KWD 1.234')
assert.equal(formatWebsiteMoney('1234', 'JPY'), 'JPY 1,234')
assert.equal(formatWebsiteMoney(null, 'QAR'), '—')
assert.equal(formatWebsiteDate('bad date'), 'Not recorded')
assert.match(formatWebsiteDate('2026-12-09T23:00:00Z', true), /10 Dec 2026/)
assert.equal(websiteOrderStatusLabel('on-hold'), 'On hold')
assert.equal(websiteOrderStatusLabel('custom-status'), 'custom status')
assert.equal(websitePaymentLabel({ status: 'refunded', datePaid: '2026-12-09' }), 'Refunded on website')
assert.equal(websitePaymentLabel({ status: 'completed', datePaid: null }), 'Payment not confirmed')

const result = (page: number, nextPage: number | null): WebsiteOrderImportResult => ({ page, nextPage, limit: 50, importedCount: 50, createdCount: 50, updatedCount: 0, unchangedCount: 0, totalOrders: 100, totalPages: 2 })
const pages: number[] = []
await importWebsiteHistory(async (page) => { pages.push(page); return result(page, page === 1 ? 2 : null) }, () => {}, () => false)
assert.deepEqual(pages, [1, 2])
let stopped = false
const stoppedPages: number[] = []
await importWebsiteHistory(async (page) => { stoppedPages.push(page); return result(page, 2) }, () => { stopped = true }, () => stopped)
assert.deepEqual(stoppedPages, [1], 'stopping does not issue another import request')
await assert.rejects(importWebsiteHistory(async (page) => result(page, page), () => {}, () => false), /invalid import pagination/)
await assert.rejects(importWebsiteHistory(async () => { throw new Error('Network failure') }, () => {}, () => false), /Network failure/)
console.log('Website order formatting, payment labels, import pagination, stopping, and failures passed')
