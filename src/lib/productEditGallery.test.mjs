import assert from 'node:assert/strict'
import { getFirstInvalidProductField, getProductEditSection, productEditSections } from './productEdit.ts'
import { getProductImageDrafts, hasProductGalleryChanges, moveProductImage, prepareProductGallery } from './productEditGallery.ts'

const product = { imageUrl: 'https://media.test/cover.jpg', images: [], updatedAt: '2026-12-01T00:00:00.000Z' }
const legacy = getProductImageDrafts(product)
assert.equal(legacy.length, 1, 'scalar-only legacy cover hydrates without clearing it')
assert.equal(legacy[0].key, 'u:https://media.test/cover.jpg')
assert.equal(hasProductGalleryChanges(legacy, legacy), false)
assert.equal(hasProductGalleryChanges([], legacy), true, 'explicit empty is a gallery change')
assert.equal(hasProductGalleryChanges([], []), false, 'untouched empty gallery is omitted')
const gallery = getProductImageDrafts({ ...product, images: [
  { id: 'second', attachmentId: 2, url: 'https://media.test/2.jpg', sortOrder: 1 },
  { id: 'first', attachmentId: 1, url: 'https://media.test/1.jpg', sortOrder: 0 },
] })
assert.deepEqual(gallery.map((image) => image.key), ['a:1', 'a:2'], 'canonical sort order, not response array order')
const moved = moveProductImage(gallery, 1, 0)
assert.equal(moved[0].key, 'a:2', 'moving to first sets cover')
assert.equal(hasProductGalleryChanges(moved, gallery), true)
assert.equal(hasProductGalleryChanges(moveProductImage(moved, 0, 1), gallery), false, 'undo restores clean state')
assert.equal(moveProductImage(gallery, 0, -1), gallery, 'out-of-bounds movement is ignored')
assert.deepEqual(await prepareProductGallery(moved, new Map(), async () => { throw new Error('unexpected upload') }), [{ key: 'a:2' }, { key: 'a:1' }])
assert.deepEqual(await prepareProductGallery([], new Map(), async () => { throw new Error('unexpected upload') }), [])

const cache = new Map()
const firstFile = { name: 'first.jpg' }
const secondFile = { name: 'second.jpg' }
const drafts = [
  { id: 'first', file: firstFile, url: 'blob:first', clientOperationId: 'stable-first' },
  { id: 'second', file: secondFile, url: 'blob:second', clientOperationId: 'stable-second' },
  { id: 'url', url: 'https://media.test/external.jpg' },
]
let calls = []
let failSecond = true
const upload = async (image) => {
  calls.push([image.id, image.clientOperationId])
  if (image.id === 'second' && failSecond) throw new Error('temporary upload error')
  return { uploadId: `uploaded-${image.id}`, imageUrl: `https://media.test/${image.id}.jpg` }
}
await assert.rejects(() => prepareProductGallery(drafts, cache, upload), /temporary/)
assert.equal(cache.has(firstFile), true, 'first upload is cached even when a later upload fails')
assert.equal(cache.has(secondFile), false)
failSecond = false
const prepared = await prepareProductGallery(drafts, cache, upload)
assert.deepEqual(calls, [['first', 'stable-first'], ['second', 'stable-second'], ['second', 'stable-second']], 'retry uses same operation ID and never uploads successful files again')
assert.deepEqual(prepared, [{ uploadId: 'uploaded-first' }, { uploadId: 'uploaded-second' }, { url: 'https://media.test/external.jpg' }])
await prepareProductGallery(drafts, cache, upload)
assert.equal(calls.length, 3, 'PATCH failure retry uses all staged references')
assert.deepEqual(await prepareProductGallery([drafts[1], drafts[0]], cache, upload), [{ uploadId: 'uploaded-second' }, { uploadId: 'uploaded-first' }], 'saved order follows current draft, not upload order')

assert.equal(productEditSections.length, 6)
for (const [field, section] of Object.entries({ name: 'general', sku: 'general', categoryId: 'general', description: 'general', imageUrl: 'images', images: 'images', weightKg: 'specifications', latinName: 'specifications', lowStockAmount: 'pricing', salePrice: 'pricing', catalogVisibility: 'catalog', position: 'catalog', attributesJson: 'advanced', metaJson: 'advanced' })) {
  assert.equal(getProductEditSection(field), section, `${field} navigates to visible section`)
}
assert.equal(getFirstInvalidProductField(['metaJson', 'salePrice', 'name']), 'name', 'validation follows editor order regardless of resolver key order')
assert.equal(getFirstInvalidProductField(['metaJson', 'salePrice']), 'salePrice')
assert.equal(getFirstInvalidProductField([]), undefined)
console.info('Product editor section mapping, gallery draft/cover/empty preservation, upload caching and retry checks passed')
