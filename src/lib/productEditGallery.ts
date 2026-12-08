import type { Product, ProductEditImageInput } from '../types/product.ts'

export const MAX_PRODUCT_IMAGES = 5
export type ProductImageDraft = {
  id: string
  url: string
  name: string
  key?: string
  file?: File
  clientOperationId?: string
}
export type CachedProductUpload = { uploadId: string; imageUrl: string }

export function getProductImageDrafts(product: Product): ProductImageDraft[] {
  const images = [...(product.images ?? [])].sort((left, right) => left.sortOrder - right.sortOrder)
  const rows = images.length ? images : product.imageUrl ? [{ url: product.imageUrl, attachmentId: null }] : []
  return rows.map((image) => {
    const key = image.attachmentId ? `a:${image.attachmentId}` : `u:${image.url}`
    return { id: key, key, url: image.url, name: image.url.split('/').pop() || 'Product image' }
  })
}

export function hasProductGalleryChanges(images: ProductImageDraft[], baseline: ProductImageDraft[]) {
  return images.length !== baseline.length || images.some((image, index) => image.id !== baseline[index]?.id)
}

export function moveProductImage(images: ProductImageDraft[], from: number, to: number) {
  if (from < 0 || from >= images.length || to < 0 || to >= images.length) return images
  const next = [...images]
  next.splice(to, 0, next.splice(from, 1)[0])
  return next
}

/** Cache each successful stage immediately, so a later upload or PATCH failure never re-uploads earlier files. */
export async function prepareProductGallery(
  images: ProductImageDraft[],
  cache: Map<File, CachedProductUpload>,
  upload: (image: ProductImageDraft & { file: File }) => Promise<CachedProductUpload>,
): Promise<ProductEditImageInput[]> {
  const payload: ProductEditImageInput[] = []
  for (const image of images) {
    if (image.file) {
      let staged = cache.get(image.file)
      if (!staged) {
        staged = await upload({ ...image, file: image.file })
        cache.set(image.file, staged)
      }
      payload.push({ uploadId: staged.uploadId })
    } else if (image.key) payload.push({ key: image.key })
    else payload.push({ url: image.url })
  }
  return payload
}
