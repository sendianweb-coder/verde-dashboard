import assert from 'node:assert/strict'
import { accountingDateRange } from './accountingDates.ts'
import { cleanSecretPatch, settingsImpactText } from './settingsForm.ts'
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
console.info('Settings credential patches, timezone/DST ranges, and diagnostic redaction checks passed')
