import assert from 'node:assert/strict'
import { accountingDateRange } from './accountingDates.ts'
import { applyRuntimeSettingsUpdate, cleanSecretPatch, generalSettingsAffectWorkbook, settingsImpactText, shouldRefreshInventoryWorkbook } from './settingsForm.ts'
import { sanitiseDiagnosticText, setRuntimePreferences, getRuntimePreferences } from './runtimePreferences.ts'

assert.deepEqual(cleanSecretPatch({ consumerKey: '', consumerSecret: '  ', webhookSecret: null, mediaPassword: 'replacement' }), { webhookSecret: null, mediaPassword: 'replacement' })
assert.deepEqual(accountingDateRange('2026-01-01', '2026-01-01', 'Asia/Qatar'), { from: '2025-12-31T21:00:00.000Z', to: '2026-01-01T20:59:59.999Z' })
const dst = accountingDateRange('2026-03-08', '2026-03-08', 'America/New_York')
assert.equal(new Date(dst.to).getTime() - new Date(dst.from).getTime() + 1, 23 * 3600000)
assert.throws(() => accountingDateRange('2026-02-30', '2026-03-01', 'UTC'))
assert.throws(() => accountingDateRange('2026-03-02', '2026-03-01', 'UTC'))
const text = sanitiseDiagnosticText('https://example.com/path?token=private#email Bearer abc.def.ghi password=unsafe person@example.com')
assert.ok(!text.includes('private') && !text.includes('abc.def.ghi') && !text.includes('unsafe') && !text.includes('person@example.com'))
setRuntimePreferences(undefined)
assert.equal(getRuntimePreferences(), undefined)
const before = { accounting: { enabled: true, strictPosting: true, defaultCurrency: 'USD', timezone: 'UTC' } }
const after = { accounting: { ...before.accounting, defaultCurrency: 'QAR', timezone: 'Asia/Qatar' } }
assert.equal(settingsImpactText(before, after, 'accounting', {}).length, 2)
const general = { appName: 'Verde', liveUpdates: false, inventoryAutosave: false, inventoryWorkbookColumns: ['height'], inventoryHiddenCategoryIds: [] }
assert.equal(generalSettingsAffectWorkbook(general, { ...general, inventoryHiddenCategoryIds: ['CAT-1'] }), false, 'visibility changes do not affect workbook settings')
assert.equal(generalSettingsAffectWorkbook(general, { ...general, inventoryWorkbookColumns: ['height', 'origin'] }), true)
assert.equal(generalSettingsAffectWorkbook(general, { ...general, appName: 'Other' }), true)
const runtime = { version: 1, general, accountingEnabled: false, errorEndpoint: '' }
assert.equal(shouldRefreshInventoryWorkbook(runtime, { ...runtime, version: 2, general: { ...general, inventoryHiddenCategoryIds: ['CAT-1'] } }), false, 'hidden-only version bump keeps the workbook fresh')
assert.equal(shouldRefreshInventoryWorkbook(runtime, { ...runtime, version: 2 }), true, 'other setting version bumps preserve existing refresh behavior')
assert.equal(shouldRefreshInventoryWorkbook(runtime, { ...runtime, version: 2, general: { ...general, inventoryHiddenCategoryIds: ['CAT-1'], inventoryWorkbookColumns: ['origin'] } }), true, 'workbook-affecting changes still refresh')
assert.equal(shouldRefreshInventoryWorkbook(runtime, { ...runtime, general: { ...general, inventoryHiddenCategoryIds: ['CAT-1'] } }), false)
assert.equal(shouldRefreshInventoryWorkbook(runtime, { ...runtime, version: 2, accountingEnabled: true }), true)
const newer = { ...runtime, version: 3, general: { ...general, inventoryHiddenCategoryIds: ['CAT-3'] } }
assert.equal(applyRuntimeSettingsUpdate(newer, { version: 2, general: { ...general, inventoryHiddenCategoryIds: ['CAT-2'] } }), newer, 'older PATCH results cannot overwrite newer runtime state')
assert.equal(applyRuntimeSettingsUpdate(newer, { version: 3, general: { ...general, appName: 'Stale' } }), newer, 'equal-version stale payloads are ignored')
const updated = applyRuntimeSettingsUpdate(newer, { version: 4, general: { ...general, inventoryHiddenCategoryIds: ['CAT-4'] } })
assert.equal(updated.version, 4)
assert.deepEqual(updated.general.inventoryHiddenCategoryIds, ['CAT-4'])
assert.equal(updated.accountingEnabled, newer.accountingEnabled)
assert.equal(applyRuntimeSettingsUpdate(undefined, { version: 4, general }), undefined)
console.info('Settings credential patches, timezone/DST ranges, diagnostic redaction, and runtime workbook refresh checks passed')
