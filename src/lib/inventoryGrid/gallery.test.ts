import assert from 'node:assert/strict'
import {
  applyGalleryResponseToRow,
  applyGalleryResponseToSession,
  galleryFileError,
  hasPendingGalleryWork,
  assertGalleryReloadSafe,
  prepareGalleryUploadOperation,
  recoverGalleryRow,
  reconcileGalleryConflict,
  canReapplyGalleryIntent,
  galleryRemainingCapacity,
  gallerySyncLabel,
  getRowGalleryImages,
  makeGalleryImageMainKeys,
  MAX_GALLERY_IMAGES,
  moveGalleryImageKeys,
} from './gallery.ts'
import { buildDirtyChanges, buildInventoryGridSession, getSessionRowId, reconcileSaveResponse, type InventoryGridRow } from './gridAdapter.ts'
import type { GalleryMutationResponse, InventoryGalleryRowState, InventoryWorkbookResponse } from '../../types/inventoryWorkbook.ts'

const galleryImage = (key: string, attachmentId: number, altText: string | null = null) => ({
  key,
  url: `https://media.example.test/${key}.jpg`,
  altText,
  attachmentId,
  siteUrl: 'https://media.example.test',
})

const rowGallery: InventoryGalleryRowState = {
  productId: 'product-1',
  revision: 7,
  syncStatus: 'SYNCED',
  syncError: null,
  hydrationStatus: 'COMPLETE',
  images: [galleryImage('a:101', 101), galleryImage('a:102', 102), galleryImage('a:103', 103)],
}

const response = (images: InventoryGalleryRowState['images'], revision: number): GalleryMutationResponse => ({
  productId: 'product-1',
  rowToken: `token-${revision}`,
  updatedAt: `2026-02-0${revision % 9}T00:00:00.000Z`,
  changed: true,
  gallery: { ...rowGallery, revision, images },
})

const responseData = {
  workbook: {
    id: 'workbook', name: 'Inventory', appVersion: 'test', locale: 'en-US', styles: {}, sheetOrder: ['sheet-a'],
    sheets: {
      'sheet-a': { id: 'sheet-a', name: 'Indoor', rowCount: 3, columnCount: 4, cellData: {
        0: { 0: { v: 'SKU' }, 1: { v: 'Name' }, 2: { v: 'Price' }, 3: { v: 'Updated' } },
        1: { 0: { v: 'A-1' }, 1: { v: 'Fern' }, 2: { v: 1.1 }, 3: { v: '2026-01-01T00:00:00.000Z' } },
      } },
    },
  },
  metadata: {
    scope: 'workbook', generatedAt: 'generation-1', sheets: [{
      sheetId: 'sheet-a', categoryId: 'cat-a', categoryName: 'Indoor', headerRowIndex: 0, firstDataRowIndex: 1, productIdColumnIndex: 0,
      rowIdentities: { 1: 'token-a' },
      rowGalleries: { 1: rowGallery },
      columns: [
        { key: 'sku', title: 'SKU', type: 'text', width: 120, readOnly: false, columnIndex: 0 },
        { key: 'name', title: 'Name', type: 'text', width: 180, readOnly: false, columnIndex: 1 },
        { key: 'price', title: 'Price', type: 'numeric', width: 100, readOnly: false, columnIndex: 2 },
        { key: 'updatedAt', title: 'Updated', type: 'calendar', width: 180, readOnly: true, columnIndex: 3 },
      ],
    }],
  },
} as const

const session = buildInventoryGridSession(responseData as unknown as Parameters<typeof buildInventoryGridSession>[0])
const rowId = getSessionRowId('sheet-a', 1)
const baseRow = session.rows[0]
assert.deepEqual(getRowGalleryImages(baseRow).map((image) => image.attachmentId), [101, 102, 103])
assert.equal(baseRow.gallery?.revision, 7)

// Typed gallery metadata is not a writable cell, so it never becomes a dirty field.
const editedRow: InventoryGridRow = { ...baseRow, price: 9.99, name: 'Fern XL' }
const dirty = buildDirtyChanges([editedRow], session)
assert.deepEqual(Object.keys(dirty[0].fields).sort(), ['name', 'price'])

// Immediate gallery mutation refreshes the token without clobbering unsaved scalars.
const applied = applyGalleryResponseToRow(editedRow, response([galleryImage('a:102', 102), galleryImage('a:101', 101)], 8))
assert.equal(applied.price, 9.99)
assert.equal(applied.name, 'Fern XL')
assert.equal(applied.rowToken, 'token-8')
assert.deepEqual(getRowGalleryImages(applied).map((image) => image.key), ['a:102', 'a:101'])

const sessionAfterGallery = applyGalleryResponseToSession(session, rowId, response([galleryImage('a:102', 102)], 8))
const baselineAfterGallery = sessionAfterGallery.baseline.get(rowId)
assert.equal(baselineAfterGallery?.rowToken, 'token-8')
assert.equal(baselineAfterGallery?.values.price, 1.1)
assert.equal(baselineAfterGallery?.values.name, 'Fern')
// The unsaved scalar edits remain dirty against the advanced baseline.
const dirtyAfterGallery = buildDirtyChanges([applied], sessionAfterGallery)
assert.deepEqual(Object.keys(dirtyAfterGallery[0].fields).sort(), ['name', 'price'])
assert.equal(dirtyAfterGallery[0].rowToken, 'token-8')

// Order helpers.
assert.deepEqual(moveGalleryImageKeys(rowGallery.images, 'a:102', -1), ['a:102', 'a:101', 'a:103'])
assert.deepEqual(moveGalleryImageKeys(rowGallery.images, 'a:102', 1), ['a:101', 'a:103', 'a:102'])
assert.equal(moveGalleryImageKeys(rowGallery.images, 'a:101', -1), null)
assert.equal(moveGalleryImageKeys(rowGallery.images, 'a:103', 1), null)
assert.deepEqual(makeGalleryImageMainKeys(rowGallery.images, 'a:103'), ['a:103', 'a:101', 'a:102'])
assert.equal(makeGalleryImageMainKeys(rowGallery.images, 'a:101'), null)

// Capacity counts pending selections so the cap holds before uploads finish.
assert.equal(MAX_GALLERY_IMAGES, 5)
assert.equal(galleryRemainingCapacity(baseRow), 2)
assert.equal(galleryRemainingCapacity(baseRow, 2), 0)
const legacyRow: InventoryGridRow = {
  ...baseRow,
  gallery: { ...rowGallery, images: [101, 102, 103, 104, 105, 106].map((id) => galleryImage(`a:${id}`, id)) },
}
assert.equal(galleryRemainingCapacity(legacyRow), 0, 'historical galleries above the cap stay read-only for additions')
assert.equal(galleryRemainingCapacity({ ...baseRow, gallery: undefined }), MAX_GALLERY_IMAGES)

// Honest per-system state labels.
assert.equal(gallerySyncLabel('FAILED'), 'Saved in app · Website update failed')
assert.equal(gallerySyncLabel('BLOCKED'), 'Saved in app · Website gallery not verified')
assert.equal(gallerySyncLabel('SYNCED'), null)
assert.equal(gallerySyncLabel('PENDING', 'Website sync is disabled in application settings.'), 'Saved in app · Website sync disabled')

// File validation.
assert.equal(galleryFileError(new File([new Uint8Array([1])], 'a.png', { type: 'image/png' })), null)
assert.equal(galleryFileError(new File([new Uint8Array([1])], 'a.gif', { type: 'image/gif' })), 'Select a JPEG, PNG, or WebP image up to 5 MB.')
assert.equal(
  galleryFileError(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.jpg', { type: 'image/jpeg' })),
  'Select a JPEG, PNG, or WebP image up to 5 MB.',
)

// Queued files are unfinished work just like uploading/failed files, including between sequential uploads.
for (const state of ['queued', 'uploading', 'failed'] as const) {
  const pending = new Map([['r', [{ state }]]])
  assert.equal(hasPendingGalleryWork(pending), true)
  assert.throws(() => assertGalleryReloadSafe(pending, 0), /Finish pending/)
  if (state !== 'failed') assert.throws(() => assertGalleryReloadSafe(pending, 0, true), /Finish pending/)
}
assert.throws(() => assertGalleryReloadSafe(new Map(), 1), /Finish pending/)
assert.doesNotThrow(() => assertGalleryReloadSafe(new Map(), 0))
assert.equal(hasPendingGalleryWork(new Map([['r', []]])), false)

const latestSession = buildInventoryGridSession(structuredClone(responseData) as unknown as Parameters<typeof buildInventoryGridSession>[0])
const latestRow = { ...latestSession.rows[0], price: 5, name: 'Remote fern', rowToken: 'latest', baseUpdatedAt: 'latest-time', gallery: { ...rowGallery, revision: 9 } }
latestSession.baseline.set(rowId, { ...latestSession.baseline.get(rowId)!, rowToken: 'latest', baseUpdatedAt: 'latest-time', values: { ...latestSession.baseline.get(rowId)!.values, price: 5, name: 'Remote fern' } })
const intended = { action: 'REORDER' as const, keys: ['a:103', 'a:102', 'a:101'] }
const recovered = reconcileGalleryConflict(session, editedRow, latestSession, latestRow, intended)
assert.equal(recovered.row.price, 9.99, 'unsaved values survive fresh row reconciliation')
assert.equal(recovered.row.name, 'Fern XL')
assert.equal(recovered.row.rowToken, 'latest')
assert.equal(recovered.row.gallery?.revision, 9)
assert.deepEqual(recovered.intent, intended, 'desired gallery intent is retained, not blindly replayed')
assert.equal(recovered.session.baseline.get(rowId)?.values.price, 5, 'oldValue now uses latest server baseline')
assert.equal(buildDirtyChanges([recovered.row], recovered.session)[0].fields.price?.newValue, 9.99)
assert.equal(canReapplyGalleryIntent(intended, rowGallery.images), true)
assert.equal(canReapplyGalleryIntent(intended, [...rowGallery.images, galleryImage('a:104', 104)]), false, 'destructive reorder never drops a concurrent image')

// Mock the actual conflict-refresh orchestration, including edits made during the delayed network response.
let resolveRefresh!: (value: Parameters<typeof buildInventoryGridSession>[0]) => void
const refreshResponse = new Promise<Parameters<typeof buildInventoryGridSession>[0]>((resolve) => { resolveRefresh = resolve })
let liveRow = editedRow
const refreshing = recoverGalleryRow(() => refreshResponse, () => ({ session, row: liveRow }), intended)
liveRow = { ...liveRow, name: 'Edited while refreshing' }
resolveRefresh(responseData as unknown as Parameters<typeof buildInventoryGridSession>[0])
const refreshed = await refreshing
assert.equal(refreshed.row.name, 'Edited while refreshing')
assert.deepEqual(refreshed.intent, intended)
assert.equal(refreshed.row.gallery?.revision, 7)

// Recover A after a server reorder, save it, apply the page's acknowledgement path, then autosave B.
const originalWorkbook = structuredClone(responseData) as unknown as InventoryWorkbookResponse
originalWorkbook.workbook.sheets['sheet-a'].cellData[2] = {
  0: { v: 'B-1' }, 1: { v: 'Palm' }, 2: { v: 2.2 }, 3: { v: '2026-01-01T00:00:00.000Z' },
}
originalWorkbook.metadata.sheets[0].rowIdentities![2] = 'token-b'
originalWorkbook.metadata.sheets[0].rowGalleries![2] = { ...rowGallery, productId: 'product-2' }
const originalSession = buildInventoryGridSession(originalWorkbook)
const [originalA, originalB] = originalSession.rows
const reorderedWorkbook = structuredClone(originalWorkbook)
const cells = reorderedWorkbook.workbook.sheets['sheet-a'].cellData
;[cells[1], cells[2]] = [cells[2], cells[1]]
cells[2][2] = { v: 5 }
cells[2][3] = { v: '2026-01-02T00:00:00.000Z' }
reorderedWorkbook.workbook.sheets['sheet-a'].name = 'Renamed indoor'
reorderedWorkbook.metadata.sheets[0].rowIdentities = { 1: 'token-b', 2: 'latest-token-a' }
reorderedWorkbook.metadata.sheets[0].rowGalleries = { 1: originalB.gallery!, 2: { ...rowGallery, revision: 9 } }
const shiftedRecovery = await recoverGalleryRow(
  async () => reorderedWorkbook,
  () => ({ session: originalSession, row: { ...originalA, price: 9.99 } }),
)
const firstDelta = buildDirtyChanges([shiftedRecovery.row, originalB], shiftedRecovery.session)
assert.deepEqual(firstDelta[0].fields.price, { oldValue: 5, newValue: 9.99 })
const firstAck = reconcileSaveResponse(shiftedRecovery.session, firstDelta, {
  clientMutationId: 'save-a', savedAt: '2026-01-03T00:00:00.000Z',
  summary: { processedRows: 1, changedRows: 1, skippedRows: 0, failedRows: 0, conflictedRows: 0 },
  rows: [{
    sheetId: firstDelta[0].sheetId, sheetName: shiftedRecovery.row.sheetName,
    rowIndex: firstDelta[0].rowIndex, displayRowNumber: shiftedRecovery.row.displayRowNumber,
    status: 'changed', refreshedRowToken: 'saved-token-a', refreshedUpdatedAt: '2026-01-03T00:00:00.000Z',
  }],
})
const acknowledgedRows = [shiftedRecovery.row, originalB].map((row) => {
  const base = firstAck.session.baseline.get(row.id)
  return base && firstAck.acknowledgedIds.has(row.id)
    ? { ...row, rowToken: base.rowToken, baseUpdatedAt: base.baseUpdatedAt, updatedAt: base.baseUpdatedAt, error: undefined }
    : row
})
const secondDelta = buildDirtyChanges(acknowledgedRows.map((row) => row.id === originalB.id ? { ...row, price: 20 } : row), firstAck.session)
const bChange = secondDelta.find((change) => change.fields.price?.newValue === 20)!
assert.equal(bChange.rowToken, 'token-b', 'A acknowledgement must never give B the A product token')
assert.deepEqual(bChange.fields.price, { oldValue: 2.2, newValue: 20 }, 'B retains its own scalar baseline')
assert.equal(secondDelta.length, 1, 'A is clean after its acknowledgement')
assert.deepEqual([...firstAck.acknowledgedIds], [originalA.id])
for (const row of [shiftedRecovery.row, shiftedRecovery.session.baseline.get(originalA.id)!]) {
  assert.equal(row.id, originalA.id)
  assert.equal(row.sheetId, originalA.sheetId)
  assert.equal(row.sheetName, originalA.sheetName)
  assert.equal(row.categoryId, originalA.categoryId)
  assert.equal(row.rowIndex, originalA.rowIndex)
  assert.equal(row.displayRowNumber, originalA.displayRowNumber)
}
assert.equal(firstDelta[0].rowIndex, 1, 'server positions are not dirty-session acknowledgement coordinates')
assert.equal(shiftedRecovery.row.rowToken, 'latest-token-a')
assert.equal(shiftedRecovery.row.gallery?.revision, 9)
assert.equal(shiftedRecovery.session.sheets[0].categoryId, shiftedRecovery.row.categoryId)
assert.deepEqual(shiftedRecovery.session.baseline.get(originalB.id), originalSession.baseline.get(originalB.id))
const movedSession = buildInventoryGridSession(reorderedWorkbook)
const movedA = movedSession.rows.find((row) => row.gallery?.productId === 'product-1')!
movedSession.baseline.set(movedA.id, { ...movedSession.baseline.get(movedA.id)!, sheetId: 'other-sheet', categoryId: 'other-category' })
assert.throws(
  () => reconcileGalleryConflict(originalSession, { ...originalA, price: 9.99 }, movedSession, movedA),
  /moved to another category.*Reload/,
  'a category-bound token cannot be safely adopted into the old sheet',
)

// Browser-persisted operation keys survive a lost response/new client selection ID.
const storedOperations = new Map<string, string>()
const storage = { getItem: (key: string) => storedOperations.get(key) ?? null, setItem: (key: string, value: string) => { storedOperations.set(key, value) } }
const replayFile = new File(['same image bytes'], 'plant.jpg', { type: 'image/jpeg' })
const operation = await prepareGalleryUploadOperation(replayFile, 'actor-a', 'first-operation', storage)
const replayOperation = await prepareGalleryUploadOperation(replayFile, 'actor-a', 'new-selection-after-reload', storage)
assert.equal(operation.id, replayOperation.id)
assert.notEqual((await prepareGalleryUploadOperation(replayFile, 'actor-b', 'different-actor', storage)).id, operation.id)

console.log('inventory gallery checks passed')
