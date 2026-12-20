import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { validateEmployeeRequestDraft } from '../../lib/employeeRequestDraft.ts'

const draft = {
  form: { projectId: 'PRJ-001', notes: '', items: [{ productId: 'p1', quantity: 1, availableQuantity: 2 }] },
  selectedProject: { id: 'PRJ-001', name: 'Example' },
  selectedProducts: [{ id: 'p1', name: 'Tree' }],
  browse: { search: '', categoryFilter: 'all', stockFilter: 'instock', pageIndex: 0 },
  newProject: { name: '', description: '', open: false },
}
assert.ok(validateEmployeeRequestDraft(draft), 'Saved employee drafts with a stock filter must restore')
assert.ok(validateEmployeeRequestDraft({ ...draft, browse: { ...draft.browse, stockFilter: 'outofstock' } }))
assert.ok(validateEmployeeRequestDraft({ ...draft, browse: { ...draft.browse, stockFilter: 'all' } }))
assert.equal(validateEmployeeRequestDraft({ ...draft, browse: { ...draft.browse, stockFilter: 'in-stock' } }), null)
const source = readFileSync(new URL('./NewRequestPage.tsx', import.meta.url), 'utf8')
assert.match(source, /restoredProductsQuery/, 'Restored employee requests must refresh product availability like admin requests')
assert.match(source, /const needsProductRefresh = draftRestored && draftItems\.length > 0/, 'Restored requests must wait for fresh products before submission')
assert.match(source, /const refreshedProductIds = new Set\(restoredProductsQuery\.data\.map\(\(product\) => product\.id\)\)/, 'Missing restored products must be checked against the fresh API result, not saved snapshots')
assert.match(source, /if \(!refreshedProductIds\.has\(item\.productId\)\)/, 'Saved active snapshots must not keep deactivated or deleted products requestable')
console.log('Employee request draft validation and restored-product parity checks passed')
