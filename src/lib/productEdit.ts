import type { Product, UpdateProductPayload } from '../types/product'
import type { UpdateProductFormValues } from './validators'

export const productEditSections = [
  { id: 'general', label: 'General', description: 'Product identity and descriptions customers see.' },
  { id: 'images', label: 'Images', description: 'Build the gallery. The first image is the cover.' },
  { id: 'specifications', label: 'Specifications', description: 'Plant details, dimensions and shipping measurements.' },
  { id: 'pricing', label: 'Pricing & inventory', description: 'Catalog prices and stock policy. Quantities and costing are managed separately.' },
  { id: 'catalog', label: 'Catalog & publishing', description: 'Control how this product appears in the catalog.' },
  { id: 'advanced', label: 'Advanced', description: 'Edit structured attributes and metadata with care.' },
] as const
export type ProductEditSection = typeof productEditSections[number]['id']

export function getProductEditSection(field: string): ProductEditSection {
  if (field === 'imageUrl' || field === 'images') return 'images'
  if (['regularPrice', 'salePrice', 'lowStockAmount', 'backordersAllowed'].includes(field)) return 'pricing'
  if (['latinName', 'potSize', 'height', 'unitOfMeasure', 'shape', 'origin', 'colorType', 'potType', 'weightKg', 'lengthCm', 'widthCm', 'heightCm'].includes(field)) return 'specifications'
  if (['published', 'featured', 'catalogVisibility', 'tags', 'brand', 'position', 'allowReviews', 'purchaseNote', 'shippingClass'].includes(field)) return 'catalog'
  if (field === 'attributesJson' || field === 'metaJson') return 'advanced'
  return 'general'
}

export function getFirstInvalidProductField(fields: string[]) {
  return productEditSections.flatMap((section) => fields.filter((field) => getProductEditSection(field) === section.id))[0]
}

const imageSizeLimit = 5 * 1024 * 1024
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const imageExtensions = /\.(jpe?g|png|webp)$/i

export function validateProductImage(image: Pick<File, 'name' | 'type' | 'size'>) {
  if (!imageTypes.has(image.type) || !imageExtensions.test(image.name)) return 'Choose a JPEG, PNG, or WebP image.'
  if (image.size > imageSizeLimit) return 'Image must be 5 MB or smaller.'
  return null
}

export async function getOrUploadProductImageUrl(
  file: File,
  staged: { file: File; imageUrl: string } | null,
  upload: (file: File) => Promise<{ imageUrl: string }>,
) {
  if (staged?.file === file) return staged.imageUrl
  return (await upload(file)).imageUrl
}

const nullableString = (value: string | null | undefined) => value ?? ''
const nullableNumber = (value: number | string | null | undefined) => {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return parsed > 0 ? parsed : null
}

export function parseOptionalNumberInput(value: unknown): number | null {
  if (value === '' || value === null || value === undefined) return null
  return Number(value)
}

export function getProductEditDefaults(product: Product, salePrice: number | string | null): UpdateProductFormValues {
  return {
    expectedUpdatedAt: product.updatedAt,
    name: product.name,
    sku: product.sku,
    categoryId: product.categoryId ?? '',
    slug: nullableString(product.slug),
    description: nullableString(product.description),
    shortDescription: nullableString(product.shortDescription),
    latinName: nullableString(product.latinName),
    potSize: nullableString(product.potSize),
    height: nullableString(product.height),
    unitOfMeasure: nullableString(product.unitOfMeasure),
    shape: nullableString(product.shape),
    origin: nullableString(product.origin),
    colorType: nullableString(product.colorType),
    potType: nullableString(product.potType),
    imageUrl: nullableString(product.imageUrl),
    regularPrice: Number(product.regularPrice ?? 0),
    salePrice: salePrice === null ? null : Number(salePrice),
    lowStockAmount: product.lowStockAmount,
    backordersAllowed: product.backordersAllowed,
    published: product.published,
    featured: product.featured,
    catalogVisibility: product.catalogVisibility ?? '__default__',
    tags: nullableString(product.tags),
    brand: nullableString(product.brand),
    weightKg: nullableNumber(product.weightKg),
    lengthCm: nullableNumber(product.lengthCm),
    widthCm: nullableNumber(product.widthCm),
    heightCm: nullableNumber(product.heightCm),
    attributesJson: product.attributes ? JSON.stringify(product.attributes, null, 2) : '',
    metaJson: product.meta ? JSON.stringify(product.meta, null, 2) : '',
    position: product.position,
    allowReviews: product.allowReviews,
    purchaseNote: nullableString(product.purchaseNote),
    shippingClass: nullableString(product.shippingClass),
  }
}

export function buildUpdateProductPayload(
  values: UpdateProductFormValues,
  defaults: UpdateProductFormValues,
): UpdateProductPayload {
  const payload: UpdateProductPayload = { expectedUpdatedAt: values.expectedUpdatedAt }
  const dirty = payload as Partial<Record<keyof UpdateProductPayload, unknown>>
  const textFields = [
    'name', 'sku', 'slug', 'description', 'shortDescription', 'latinName', 'potSize', 'height',
    'unitOfMeasure', 'shape', 'origin', 'colorType', 'potType', 'imageUrl', 'tags', 'brand',
    'purchaseNote', 'shippingClass',
  ] as const

  for (const field of textFields) {
    if (values[field] === defaults[field]) continue
    const value = values[field]
    dirty[field] = typeof value === 'string' && value.trim()
      ? field === 'name' || field === 'sku' ? value.trim() : value
      : field === 'name' || field === 'sku' ? '' : null
  }

  if (values.categoryId !== defaults.categoryId) payload.categoryId = values.categoryId || null
  if (values.regularPrice !== defaults.regularPrice) payload.regularPrice = values.regularPrice
  if (values.salePrice !== defaults.salePrice) payload.salePrice = values.salePrice
  if (values.lowStockAmount !== defaults.lowStockAmount) payload.lowStockAmount = values.lowStockAmount
  if (values.backordersAllowed !== defaults.backordersAllowed) payload.backordersAllowed = values.backordersAllowed
  if (values.published !== defaults.published) payload.published = values.published
  if (values.featured !== defaults.featured) payload.featured = values.featured
  if (values.catalogVisibility !== defaults.catalogVisibility) {
    payload.catalogVisibility = values.catalogVisibility === '__default__' ? null : values.catalogVisibility
  }
  if (values.weightKg !== defaults.weightKg) payload.weightKg = values.weightKg
  if (values.lengthCm !== defaults.lengthCm) payload.lengthCm = values.lengthCm
  if (values.widthCm !== defaults.widthCm) payload.widthCm = values.widthCm
  if (values.heightCm !== defaults.heightCm) payload.heightCm = values.heightCm
  if (values.position !== defaults.position) payload.position = values.position
  if (values.allowReviews !== defaults.allowReviews) payload.allowReviews = values.allowReviews

  if (values.attributesJson !== defaults.attributesJson) {
    payload.attributes = values.attributesJson.trim() ? JSON.parse(values.attributesJson) as Record<string, unknown> : null
  }
  if (values.metaJson !== defaults.metaJson) {
    payload.meta = values.metaJson.trim() ? JSON.parse(values.metaJson) as Record<string, unknown> : null
  }

  return payload
}

export function hasProductChanges(payload: UpdateProductPayload) {
  return Object.keys(payload).some((key) => key !== 'expectedUpdatedAt')
}
