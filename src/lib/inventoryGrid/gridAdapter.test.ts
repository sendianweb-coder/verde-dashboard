import assert from 'node:assert/strict'
import {
  buildInventoryColumnState,
  getAvailableInventoryColumns,
  getDefaultInventoryColumnLayout,
  getInventoryColumnLayoutFromState,
  getInventoryColumnStorageKey,
  INVENTORY_COLUMN_LAYOUT_VERSION,
  normalizeInventoryColumnLayout,
  readInventoryColumnLayout,
  writeInventoryColumnLayout,
} from './columnLayout.ts'
import { buildDirtyChanges, buildDraftBody, buildInventoryGridSession, createInventoryGridHistory, getSessionRowId, partitionInventoryGridRows, reapplyStaleInventoryChanges, reconcileSaveResponse, recordInventoryGridEdit, redoInventoryGridEdit, restoreInventoryGridDraft, serializeInventoryGridDraft, undoInventoryGridEdit, validateInventoryField, validateInventoryGridStoredDraft } from './gridAdapter.ts'

const response = {
  workbook: {
    id: 'workbook', name: 'Inventory', appVersion: 'legacy', locale: 'en-US', styles: {}, sheetOrder: ['sheet-a', 'sheet-b'],
    sheets: {
      'sheet-a': { id: 'sheet-a', name: 'Indoor', rowCount: 4, columnCount: 5, cellData: {
        0: { 0: { v: 'SKU' }, 1: { v: 'Name' }, 2: { v: 'Price' }, 3: { v: 'Qty' }, 4: { v: 'Updated' } },
        1: { 0: { v: 'A-1' }, 1: { v: 'Fern' }, 2: { v: 1.1 }, 3: { v: 2.5 }, 4: { v: '2026-01-01T00:00:00.000Z' } },
        2: { 0: { v: 'A-2' }, 1: { v: 'Palm' }, 2: { v: null }, 3: { v: 0 }, 4: { v: '2026-01-02T00:00:00.000Z' } },
      } },
      'sheet-b': { id: 'sheet-b', name: 'Outdoor', rowCount: 2, columnCount: 5, cellData: { 0: { 0: { v: 'SKU' } } } },
    },
  },
  metadata: {
    scope: 'workbook', generatedAt: 'generation-1', sheets: [
      { sheetId: 'sheet-a', categoryId: 'cat-a', categoryName: 'Indoor', headerRowIndex: 0, firstDataRowIndex: 1, productIdColumnIndex: 0, rowIdentities: { 1: 'token-a', 2: 'token-b' }, columns: [
        { key: 'sku', title: 'SKU', type: 'text', width: 120, readOnly: false, required: true, productField: 'sku', columnIndex: 0 },
        { key: 'name', title: 'Name', type: 'text', width: 180, readOnly: false, required: true, productField: 'name', columnIndex: 1 },
        { key: 'price', title: 'Price', type: 'numeric', width: 100, readOnly: false, productField: 'price', columnIndex: 2 },
        { key: 'totalQuantity', title: 'Qty', type: 'numeric', width: 100, readOnly: false, productField: 'totalQuantity', columnIndex: 3 },
        { key: 'updatedAt', title: 'Updated', type: 'calendar', width: 180, readOnly: true, columnIndex: 4 },
      ] },
      { sheetId: 'sheet-b', categoryId: 'cat-b', categoryName: 'Outdoor', headerRowIndex: 0, firstDataRowIndex: 1, productIdColumnIndex: 0, rowIdentities: {}, columns: [] },
    ],
  },
} as const

const session = buildInventoryGridSession(response as unknown as Parameters<typeof buildInventoryGridSession>[0])
assert.equal(session.rows.length, 2)
assert.equal(session.sheets[1]?.categoryName, 'Outdoor')
assert.equal(session.rows[0]?.id, getSessionRowId('sheet-a', 1))
assert.equal(session.rows[0]?.price, 1.1)
assert.equal(session.rows[1]?.price, null)

const edited = session.rows.map((row) => row.id === getSessionRowId('sheet-a', 1) ? { ...row, sku: 'A-EDITED', price: 2.25 } : row)
const changes = buildDirtyChanges(edited, session)
assert.equal(changes.length, 1)
assert.equal(changes[0]?.rowToken, 'token-a')
assert.equal(changes[0]?.fields.sku?.oldValue, 'A-1')
assert.equal(changes[0]?.fields.price?.oldValue, 1.1)
assert.equal(changes[0]?.fields.price?.newValue, 2.25)

assert.equal(validateInventoryField('price', '1.1').valid, true)
assert.equal(validateInventoryField('price', '1.111').valid, false)
assert.equal(validateInventoryField('totalQuantity', '').valid, false)
assert.equal(validateInventoryField('price', '').valid, false)
assert.equal(validateInventoryField('totalQuantity', 'not-a-number').valid, false)
assert.equal(validateInventoryField('totalQuantity', 2147483647).valid, true)
assert.equal(validateInventoryField('totalQuantity', 2147483647.001).valid, false)
assert.equal(validateInventoryField('imageUrl', `https://${'x'.repeat(400)}.example/image.png`).valid, true)
assert.equal(validateInventoryField('published', 'false').value, false)
assert.equal(validateInventoryField('catalogVisibility', 'visible').valid, true)
assert.equal(validateInventoryField('catalogVisibility', 'invalid').valid, false)

const draft = { id: 'draft:1', kind: 'draft' as const, sheetId: 'sheet-a', sheetName: 'Indoor', categoryId: 'cat-a', rowIndex: 3, displayRowNumber: 4, draftOrder: 1, sku: 'D-1', name: 'Draft', price: 0, totalQuantity: 1 }
const newerDraft = { ...draft, id: 'draft:2', rowIndex: 4, displayRowNumber: 5, draftOrder: 2 }
const imageWritableColumns = new Map(session.writableColumnsBySheet)
imageWritableColumns.set('sheet-a', new Set([...session.writableColumnsBySheet.get('sheet-a')!, 'imageUrl']))
const imageWritableSession = { ...session, writableColumnsBySheet: imageWritableColumns }
const retainedRows = edited.map((row) => row.id === getSessionRowId('sheet-a', 1) ? { ...row, imageUrl: 'https://example.com/plant.png' } : row)
const retainedDraft = { ...draft, imageUrl: 'blob:temporary-preview' }
const savedGridDraft = serializeInventoryGridDraft([...retainedRows, retainedDraft], imageWritableSession, 'sheet-a')
assert.deepEqual(validateInventoryGridStoredDraft(savedGridDraft), savedGridDraft)
assert.equal('imageUrl' in (savedGridDraft.changes[0]?.fields ?? {}), false)
assert.equal(JSON.stringify(savedGridDraft).includes('token-a'), false)
assert.equal(JSON.stringify(savedGridDraft).includes('temporary-preview'), false)
const restoredGrid = restoreInventoryGridDraft(session, savedGridDraft)
assert.equal(restoredGrid.rows.find((row) => row.id === getSessionRowId('sheet-a', 1))?.sku, 'A-EDITED')
assert.equal(restoredGrid.rows.find((row) => row.id === 'draft:1')?.name, 'Draft')
const freshCellData = {
  ...response.workbook.sheets['sheet-a']!.cellData,
  1: { ...response.workbook.sheets['sheet-a']!.cellData[1], 4: { v: '2026-02-01T00:00:00.000Z' } },
}
const freshWorkbook = {
  ...response,
  workbook: {
    ...response.workbook,
    sheets: {
      ...response.workbook.sheets,
      'sheet-a': { ...response.workbook.sheets['sheet-a'], cellData: freshCellData },
    },
  },
}
const freshSession = buildInventoryGridSession(freshWorkbook as unknown as Parameters<typeof buildInventoryGridSession>[0])
const staleRestore = restoreInventoryGridDraft(freshSession, savedGridDraft)
assert.equal(staleRestore.staleChanges.length, 1)
assert.equal(staleRestore.rows.find((row) => row.id === getSessionRowId('sheet-a', 1))?.sku, 'A-1')
const reapplied = reapplyStaleInventoryChanges(staleRestore.rows, freshSession, staleRestore.staleChanges)
assert.equal(reapplied.remaining.length, 0)
assert.equal(buildDirtyChanges(reapplied.rows, freshSession)[0]?.fields.sku?.oldValue, 'A-1')
const partition = partitionInventoryGridRows([session.rows[0]!, draft, newerDraft])
assert.deepEqual(partition.pinnedTopRows.map((row) => row.id), ['draft:2', 'draft:1'])
assert.deepEqual(partition.bodyRows.map((row) => row.id), [session.rows[0]!.id])
assert.deepEqual(partitionInventoryGridRows([session.rows[0]!, draft, newerDraft], new Set(['draft:1'])).bodyRows.map((row) => row.id), [session.rows[0]!.id, 'draft:2'])
assert.equal('body' in buildDraftBody(draft, session.sheets[0]!.columns), true)
assert.equal('error' in buildDraftBody({ ...draft, sku: '' }, session.sheets[0]!.columns), true)

const responseWithPartialFailure = {
  savedAt: '2026-01-03T00:00:00.000Z', clientMutationId: 'm1', summary: { processedRows: 2, changedRows: 1, skippedRows: 0, failedRows: 1, conflictedRows: 1 },
  rows: [
    { sheetId: 'sheet-a', sheetName: 'Indoor', rowIndex: 1, displayRowNumber: 2, status: 'changed' as const, refreshedRowToken: 'token-a-2', refreshedUpdatedAt: 'generation-2' },
    { sheetId: 'sheet-a', sheetName: 'Indoor', rowIndex: 2, displayRowNumber: 3, status: 'failed' as const, message: 'Rejected' },
  ],
}
const reconciled = reconcileSaveResponse(session, changes, responseWithPartialFailure)
assert.equal(reconciled.acknowledgedIds.has(getSessionRowId('sheet-a', 1)), true)
assert.equal(reconciled.session.baseline.get(getSessionRowId('sheet-a', 1))?.rowToken, 'token-a-2')
assert.equal(reconciled.failedIds.size, 0)
const failedChange = buildDirtyChanges(session.rows.map((row) => row.id === getSessionRowId('sheet-a', 2) ? { ...row, name: 'Rejected edit' } : row), session)
const failedReconciled = reconcileSaveResponse(session, failedChange, { ...responseWithPartialFailure, rows: [responseWithPartialFailure.rows[1]], summary: { ...responseWithPartialFailure.summary, changedRows: 0, failedRows: 1, conflictedRows: 0 } })
assert.equal(failedReconciled.failedIds.has(getSessionRowId('sheet-a', 2)), true)
assert.equal(reconciled.session.baseline.get(getSessionRowId('sheet-a', 1))?.values.sku, 'A-EDITED')

let history = createInventoryGridHistory()
history = recordInventoryGridEdit(history, { rowId: 'row', field: 'sku', before: 'A-1', after: 'A-2' })
const undone = undoInventoryGridEdit(history)
assert.equal(undone.entry?.before, 'A-1')
const redone = redoInventoryGridEdit(undone.history)
assert.equal(redone.entry?.after, 'A-2')
history = recordInventoryGridEdit(redone.history, { rowId: 'row', field: 'sku', before: 'A-2', after: 'A-3' })
assert.equal(history.redo.length, 0)

// View order and rotating tokens must never become row identity.
assert.deepEqual(buildDirtyChanges([...edited].reverse(), session), changes)
const reordered = buildInventoryGridSession({ ...response, workbook: { ...response.workbook, sheetOrder: ['sheet-b', 'sheet-a'] } } as unknown as Parameters<typeof buildInventoryGridSession>[0])
assert.equal(reordered.sheets[0]?.sheetId, 'sheet-b')
const secondEdit = edited.map((row) => row.id === getSessionRowId('sheet-a', 1) ? { ...row, rowToken: 'token-a-2', baseUpdatedAt: 'generation-2', name: 'Fern edited again' } : row)
const secondChanges = buildDirtyChanges(secondEdit, reconciled.session)
assert.deepEqual(secondChanges[0]?.fields, { name: { oldValue: 'Fern', newValue: 'Fern edited again' } })
assert.equal(secondChanges[0]?.rowToken, 'token-a-2')
assert.equal(buildDirtyChanges(session.rows, session).length, 0)
assert.equal(buildDirtyChanges([{ ...session.rows[0]!, updatedAt: 'forged', costPrice: 9 }], session).length, 0)
assert.equal(validateInventoryField('costPrice', 1.1234).valid, true)
assert.equal(validateInventoryField('costPrice', 1.12345).valid, false)
assert.equal(validateInventoryField('salePrice', '').value, null)
assert.equal(validateInventoryField('price', Number.POSITIVE_INFINITY).valid, false)
assert.equal(validateInventoryField('totalQuantity', -1).valid, false)
assert.equal(validateInventoryField('imageUrl', 'javascript:alert(1)').valid, false)
assert.equal(validateInventoryField('name', '=A1').value, '=A1')
assert.equal(validateInventoryField('sku', 'x'.repeat(129)).valid, false)
const readOnlyName = session.sheets[0]!.columns.map((column) => column.key === 'name' ? { ...column, readOnly: true } : column)
assert.ok('error' in buildDraftBody({ ...draft, name: undefined }, readOnlyName), 'read-only metadata must not manufacture editable draft fields')

const layoutColumns = [
  { key: 'sku', title: 'SKU', type: 'text', width: 120, readOnly: false, productField: 'sku', alwaysVisible: true, columnIndex: 0 },
  { key: 'name', title: 'Name', type: 'text', width: 180, readOnly: false, productField: 'name', alwaysVisible: true, columnIndex: 1 },
  { key: 'latinName', title: 'Latin name', type: 'text', width: 180, readOnly: false, productField: 'latinName', columnIndex: 2 },
  { key: 'costPrice', title: 'Cost price', type: 'numeric', width: 100, readOnly: false, productField: 'costPrice', minimumRole: 'ADMIN' as const, columnIndex: 3 },
  { key: 'newField', title: 'New field', type: 'text', width: 100, readOnly: false, productField: 'newField', columnIndex: 4 },
  { key: 'error', title: 'Needs attention', type: 'text', width: 100, readOnly: true, columnIndex: 5 },
] as const
const groupedLayoutColumns = [
  { key: 'sku', title: 'SKU', type: 'text', width: 120, readOnly: false, required: true, columnIndex: 0 },
  { key: 'name', title: 'Name', type: 'text', width: 180, readOnly: false, required: true, columnIndex: 1 },
  { key: 'price', title: 'Price', type: 'numeric', width: 100, readOnly: false, columnIndex: 2 },
  { key: 'costPrice', title: 'Cost price', type: 'numeric', width: 100, readOnly: false, productField: 'costPrice', minimumRole: 'ADMIN' as const, columnIndex: 3 },
  { key: 'latinName', title: 'Latin name', type: 'text', width: 180, readOnly: false, columnIndex: 4 },
  { key: 'totalQuantity', title: 'Total quantity', type: 'numeric', width: 100, readOnly: false, columnIndex: 5 },
  { key: 'unitOfMeasure', title: 'UOM', type: 'text', width: 100, readOnly: false, columnIndex: 6 },
  { key: 'updatedAt', title: 'Updated', type: 'calendar', width: 180, readOnly: true, columnIndex: 7 },
  { key: 'newField', title: 'New field', type: 'text', width: 100, readOnly: false, columnIndex: 8 },
] as const
assert.deepEqual(getDefaultInventoryColumnLayout(groupedLayoutColumns, 'ADMIN').orderedColumnIds, [
  'sku', 'name', 'price', 'totalQuantity', 'unitOfMeasure', 'costPrice', 'latinName', 'updatedAt', 'newField',
])
assert.deepEqual(getAvailableInventoryColumns(groupedLayoutColumns, 'STORE_KEEPER').map((column) => column.key), [
  'sku', 'name', 'price', 'latinName', 'totalQuantity', 'unitOfMeasure', 'updatedAt', 'newField',
])
assert.deepEqual(getDefaultInventoryColumnLayout(groupedLayoutColumns, 'STORE_KEEPER').orderedColumnIds, [
  'sku', 'name', 'price', 'latinName', 'totalQuantity', 'unitOfMeasure', 'updatedAt', 'newField',
])

const storeKeeperLayout = normalizeInventoryColumnLayout({ orderedColumnIds: ['newField', 'costPrice', 'missing', 'sku', 'sku'], hiddenColumnIds: ['sku', 'latinName', 'costPrice', 'error'] }, layoutColumns, 'STORE_KEEPER')
assert.deepEqual(storeKeeperLayout.orderedColumnIds, ['newField', 'sku', 'name', 'latinName'])
assert.deepEqual(storeKeeperLayout.hiddenColumnIds, ['latinName'])
assert.equal(getInventoryColumnStorageKey('ADMIN', 'category-a') === getInventoryColumnStorageKey('STORE_KEEPER', 'category-a'), false)
assert.equal(getInventoryColumnStorageKey('ADMIN', 'category-a') === getInventoryColumnStorageKey('ADMIN', 'category-b'), false)
assert.deepEqual(getDefaultInventoryColumnLayout(layoutColumns, 'STORE_KEEPER').orderedColumnIds, ['sku', 'name', 'latinName', 'newField'])
assert.deepEqual(getInventoryColumnLayoutFromState([
  { colId: 'error', hide: false },
  { colId: 'newField', hide: false },
  { colId: 'sku', hide: false },
  { colId: 'latinName', hide: true },
  { colId: 'draftActions', hide: false },
], layoutColumns, 'STORE_KEEPER'), { orderedColumnIds: ['newField', 'sku', 'latinName', 'name'], hiddenColumnIds: ['latinName'] })

assert.deepEqual(buildInventoryColumnState(storeKeeperLayout, layoutColumns, 'STORE_KEEPER', ['error', 'draftActions', 'costPrice']), [
  { colId: 'error', hide: false },
  { colId: 'draftActions', hide: false },
  { colId: 'newField', hide: false },
  { colId: 'sku', hide: false },
  { colId: 'name', hide: false },
  { colId: 'latinName', hide: true },
])

const storageValues = new Map<string, string>()
const storage = {
  getItem: (key: string) => storageValues.get(key) ?? null,
  setItem: (key: string, value: string) => { storageValues.set(key, value) },
  removeItem: (key: string) => { storageValues.delete(key) },
}
const layoutKey = getInventoryColumnStorageKey('STORE_KEEPER', 'category-a')
assert.equal(writeInventoryColumnLayout(storage, layoutKey, storeKeeperLayout), true)
assert.deepEqual(readInventoryColumnLayout(storage, layoutKey, layoutColumns, 'STORE_KEEPER').layout, storeKeeperLayout)

const migrationKey = getInventoryColumnStorageKey('ADMIN', 'category-migration')
const legacyMigrationKey = migrationKey.replace(`:v${INVENTORY_COLUMN_LAYOUT_VERSION}:`, ':v1:')
storageValues.set(legacyMigrationKey, JSON.stringify({
  version: 1,
  orderedColumnIds: ['sku', 'name', 'price', 'costPrice', 'latinName', 'unitOfMeasure', 'totalQuantity'],
  hiddenColumnIds: ['latinName', 'costPrice'],
}))
const migratedLayout = readInventoryColumnLayout(storage, migrationKey, groupedLayoutColumns, 'ADMIN')
assert.equal(migratedLayout.hadStoredValue, true)
assert.deepEqual(migratedLayout.layout.orderedColumnIds, ['sku', 'name', 'price', 'totalQuantity', 'unitOfMeasure', 'costPrice', 'latinName', 'updatedAt', 'newField'])
assert.deepEqual(migratedLayout.layout.hiddenColumnIds, ['costPrice', 'latinName'])
assert.equal(storageValues.has(legacyMigrationKey), false)
assert.equal(JSON.parse(storageValues.get(migrationKey) ?? '{}').version, INVENTORY_COLUMN_LAYOUT_VERSION)

const rearrangedLayout = {
  orderedColumnIds: ['sku', 'name', 'price', 'costPrice', 'latinName', 'totalQuantity', 'unitOfMeasure', 'updatedAt', 'newField'],
  hiddenColumnIds: ['latinName'],
}
assert.equal(writeInventoryColumnLayout(storage, migrationKey, rearrangedLayout), true)
assert.deepEqual(readInventoryColumnLayout(storage, migrationKey, groupedLayoutColumns, 'ADMIN').layout, rearrangedLayout)

const columnsWithoutOptionalFields = groupedLayoutColumns.filter((column) => !['unitOfMeasure', 'costPrice'].includes(column.key))
assert.deepEqual(getDefaultInventoryColumnLayout(columnsWithoutOptionalFields, 'ADMIN').orderedColumnIds, ['sku', 'name', 'price', 'latinName', 'totalQuantity', 'updatedAt', 'newField'])
const missingOptionalKey = getInventoryColumnStorageKey('ADMIN', 'category-missing-optional')
const missingOptionalLegacyKey = missingOptionalKey.replace(`:v${INVENTORY_COLUMN_LAYOUT_VERSION}:`, ':v1:')
storageValues.set(missingOptionalLegacyKey, JSON.stringify({ orderedColumnIds: ['sku', 'name', 'price', 'totalQuantity', 'unitOfMeasure', 'costPrice', 'latinName'] }))
const missingOptionalLayout = readInventoryColumnLayout(storage, missingOptionalKey, columnsWithoutOptionalFields, 'ADMIN').layout
assert.deepEqual(missingOptionalLayout.orderedColumnIds, ['sku', 'name', 'price', 'totalQuantity', 'latinName', 'updatedAt', 'newField'])
assert.equal(missingOptionalLayout.orderedColumnIds.includes('unitOfMeasure'), false)
assert.equal(missingOptionalLayout.orderedColumnIds.includes('costPrice'), false)

const storeKeeperMigrationKey = getInventoryColumnStorageKey('STORE_KEEPER', 'category-store-migration')
const storeKeeperLegacyMigrationKey = storeKeeperMigrationKey.replace(`:v${INVENTORY_COLUMN_LAYOUT_VERSION}:`, ':v1:')
storageValues.set(storeKeeperLegacyMigrationKey, JSON.stringify({ orderedColumnIds: ['sku', 'name', 'price', 'costPrice', 'latinName', 'unitOfMeasure', 'totalQuantity'], hiddenColumnIds: ['costPrice'] }))
const storeKeeperMigratedLayout = readInventoryColumnLayout(storage, storeKeeperMigrationKey, groupedLayoutColumns, 'STORE_KEEPER').layout
assert.deepEqual(storeKeeperMigratedLayout.orderedColumnIds, ['sku', 'name', 'price', 'latinName', 'totalQuantity', 'unitOfMeasure', 'updatedAt', 'newField'])
assert.equal(storeKeeperMigratedLayout.orderedColumnIds.includes('costPrice'), false)
assert.equal(storeKeeperMigratedLayout.hiddenColumnIds.includes('costPrice'), false)

const corruptLegacyKey = getInventoryColumnStorageKey('ADMIN', 'category-corrupt-legacy')
const corruptLegacyStorageKey = corruptLegacyKey.replace(`:v${INVENTORY_COLUMN_LAYOUT_VERSION}:`, ':v1:')
storageValues.set(corruptLegacyStorageKey, '{bad json')
assert.deepEqual(readInventoryColumnLayout(storage, corruptLegacyKey, groupedLayoutColumns, 'ADMIN').layout, getDefaultInventoryColumnLayout(groupedLayoutColumns, 'ADMIN'))

storageValues.set(layoutKey, '{bad json')
assert.deepEqual(readInventoryColumnLayout(storage, layoutKey, layoutColumns, 'STORE_KEEPER').layout, getDefaultInventoryColumnLayout(layoutColumns, 'STORE_KEEPER'))
const failingStorage = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
assert.equal(readInventoryColumnLayout(failingStorage, layoutKey, layoutColumns, 'STORE_KEEPER').storageAvailable, false)
assert.equal(writeInventoryColumnLayout(failingStorage, layoutKey, storeKeeperLayout), false)
console.log('inventory grid adapter regression checks passed')
