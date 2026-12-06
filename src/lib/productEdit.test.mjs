import assert from 'node:assert/strict'
import { buildUpdateProductPayload, getOrUploadProductImageUrl, getProductEditDefaults, hasProductChanges, parseOptionalNumberInput, validateProductImage } from './productEdit.ts'
import { createProductSchema, updateProductSchema } from './validators.ts'

const createDefaults = {
  name: 'Olive', sku: 'olive-1', categoryId: 'trees', regularPrice: 0, costPrice: null, totalQuantity: 0, imageUrl: '', images: [], substituteProductIds: [],
  description: '', shortDescription: '', latinName: '', potSize: '', height: '', unitOfMeasure: 'Each', shape: '', origin: '', colorType: '', potType: '', variety: '', grade: '', supplierName: '', catalogVisibility: 'visible',
  slug: '', tags: '', brand: '', purchaseNote: '', shippingClass: '', salePrice: null, weightKg: null, lengthCm: null, widthCm: null, heightCm: null,
  lowStockAmount: null, position: null, backordersAllowed: false, published: true, featured: false, allowReviews: true,
}
assert.equal(createProductSchema.safeParse(createDefaults).success, true)
assert.equal(createProductSchema.safeParse({ ...createDefaults, categoryId: '' }).success, false)
assert.equal(createProductSchema.safeParse({ ...createDefaults, regularPrice: 1.234 }).success, false)
assert.equal(createProductSchema.safeParse({ ...createDefaults, images: [{ url: 'ftp://example.com/image.jpg' }] }).success, false)
assert.equal(createProductSchema.safeParse({ ...createDefaults, totalQuantity: 2.5 }).success, true)
assert.equal(createProductSchema.safeParse({ ...createDefaults, totalQuantity: 0.0001 }).success, false)

const product = {
  id: 'p1',
  woocommerceId: null,
  name: 'Olive',
  sku: 'Olv-001',
  slug: null,
  description: null,
  shortDescription: null,
  regularPrice: '0.00',
  totalQuantity: 3,
  reservedQuantity: 1,
  availableQuantity: 2,
  stockStatus: 'instock',
  lowStockAmount: null,
  backordersAllowed: false,
  categoryId: 'cat1',
  category: { id: 'cat1', name: 'Trees' },
  imageUrl: 'https://example.com/olive.jpg',
  isActive: true,
  published: true,
  featured: false,
  catalogVisibility: null,
  tags: null,
  brand: null,
  height: null,
  potSize: null,
  unitOfMeasure: null,
  latinName: null,
  shape: null,
  origin: null,
  colorType: null,
  potType: null,
  weightKg: null,
  lengthCm: '10.500',
  widthCm: null,
  heightCm: null,
  position: null,
  allowReviews: true,
  purchaseNote: null,
  shippingClass: null,
  attributes: { supplier: { ref: 'A-1' } },
  meta: null,
  lastSyncedAt: null,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-02T00:00:00.000Z',
}

const defaults = getProductEditDefaults(product, '0.00')
assert.equal(defaults.regularPrice, 0)
assert.equal(defaults.salePrice, 0)
assert.equal(defaults.lengthCm, 10.5)
assert.equal(defaults.sku, 'Olv-001', 'existing SKU casing is preserved')
assert.equal(parseOptionalNumberInput(null), null, 'null defaults stay null during registration')
assert.equal(parseOptionalNumberInput(''), null, 'blank inputs stay null')
assert.equal(parseOptionalNumberInput(0), 0, 'valid zero values are preserved')
assert.equal(updateProductSchema.safeParse(defaults).success, true, 'nullable measurements validate untouched optional fields')
const unchanged = buildUpdateProductPayload(defaults, defaults)
assert.deepEqual(unchanged, { expectedUpdatedAt: product.updatedAt })
assert.equal(hasProductChanges(unchanged), false)

const allEdits = buildUpdateProductPayload({
  ...defaults,
  name: 'Updated olive', sku: 'Olv-002', categoryId: 'cat2', slug: 'updated-olive',
  description: 'Description', shortDescription: 'Short', latinName: 'Olea europaea', potSize: '45 cm',
  height: '1.5 m', unitOfMeasure: 'each', shape: 'round', origin: 'Italy', colorType: 'green', potType: 'clay',
  imageUrl: 'https://example.com/new.jpg', regularPrice: 12.5, salePrice: 9.5, lowStockAmount: 2,
  backordersAllowed: true, published: false, featured: true, catalogVisibility: 'visible', tags: 'tree', brand: 'Verde',
  weightKg: 3.5, lengthCm: 20, widthCm: 15, heightCm: 50, position: 4, allowReviews: false,
  purchaseNote: 'Handle carefully', shippingClass: 'oversize', attributesJson: '{"supplier":{"ref":"B-2"}}',
  metaJson: '{"source":"test"}',
}, defaults)
assert.deepEqual(Object.keys(allEdits).sort(), [
  'expectedUpdatedAt', 'name', 'sku', 'categoryId', 'slug', 'description', 'shortDescription', 'latinName', 'potSize',
  'height', 'unitOfMeasure', 'shape', 'origin', 'colorType', 'potType', 'imageUrl', 'regularPrice', 'salePrice',
  'lowStockAmount', 'backordersAllowed', 'published', 'featured', 'catalogVisibility', 'tags', 'brand', 'weightKg',
  'lengthCm', 'widthCm', 'heightCm', 'position', 'allowReviews', 'purchaseNote', 'shippingClass', 'attributes', 'meta',
].sort())
assert.equal(allEdits.expectedUpdatedAt, product.updatedAt)
assert.deepEqual(allEdits.attributes, { supplier: { ref: 'B-2' } })

const rename = buildUpdateProductPayload({ ...defaults, name: 'Olive Tree' }, defaults)
assert.deepEqual(rename, { expectedUpdatedAt: product.updatedAt, name: 'Olive Tree' })
assert.equal('sku' in rename, false, 'untouched SKU is omitted')

const cleared = buildUpdateProductPayload({
  ...defaults,
  categoryId: '',
  imageUrl: '',
  description: ' ',
  salePrice: null,
  regularPrice: 12.5,
  lengthCm: null,
  attributesJson: '',
}, defaults)
assert.deepEqual(cleared, {
  expectedUpdatedAt: product.updatedAt,
  description: null,
  imageUrl: null,
  regularPrice: 12.5,
  salePrice: null,
  categoryId: null,
  lengthCm: null,
  attributes: null,
})

const visibility = buildUpdateProductPayload({ ...defaults, catalogVisibility: 'hidden' }, defaults)
assert.equal(visibility.catalogVisibility, 'hidden')
assert.equal(updateProductSchema.safeParse({ ...defaults, attributesJson: '{broken' }).success, false)
assert.equal(updateProductSchema.safeParse({ ...defaults, metaJson: '[]' }).success, false)
assert.equal(updateProductSchema.safeParse({ ...defaults, name: ' ' }).success, false)
assert.equal(updateProductSchema.safeParse({ ...defaults, imageUrl: 'ftp://example.com/olive.jpg' }).success, false)
assert.equal(updateProductSchema.safeParse({ ...defaults, imageUrl: 'https://example.com/new.jpg' }).success, true)
assert.equal(updateProductSchema.safeParse({ ...defaults, regularPrice: -1 }).success, false)
assert.equal(updateProductSchema.safeParse({ ...defaults, regularPrice: 1.234 }).success, false)
assert.equal(updateProductSchema.safeParse({ ...defaults, weightKg: 1.234 }).success, true)
assert.equal(updateProductSchema.safeParse({ ...defaults, weightKg: 1.2345 }).success, false)
assert.equal(updateProductSchema.safeParse({ ...defaults, lengthCm: 10.501 }).success, false)
assert.equal(validateProductImage({ name: 'new.webp', type: 'image/webp', size: 5 * 1024 * 1024 }), null)
assert.equal(validateProductImage({ name: 'bad.gif', type: 'image/gif', size: 100 }), 'Choose a JPEG, PNG, or WebP image.')
assert.equal(validateProductImage({ name: 'too-large.png', type: 'image/png', size: 5 * 1024 * 1024 + 1 }), 'Image must be 5 MB or smaller.')
const imageFile = { name: 'replace.jpg', type: 'image/jpeg', size: 100 }
let uploadCount = 0
let stagedImage = null
let patchAttempts = 0
const retryProductSave = async () => {
  const imageUrl = await getOrUploadProductImageUrl(imageFile, stagedImage, async () => {
    uploadCount += 1
    return { imageUrl: 'https://example.com/uploaded.jpg' }
  })
  stagedImage = { file: imageFile, imageUrl }
  patchAttempts += 1
  if (patchAttempts === 1) throw new Error('PATCH failed after media upload')
  return imageUrl
}
await assert.rejects(retryProductSave, /PATCH failed/)
assert.equal(await retryProductSave(), 'https://example.com/uploaded.jpg')
assert.equal(uploadCount, 1, 'retry after PATCH failure reuses the successful upload')
console.info('Product edit payload, nullable values, image validation/retry, and JSON checks passed')
