import { ImageOff, X, ZoomIn } from 'lucide-react'
import { useState, type ReactElement } from 'react'

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useProduct } from '@/hooks/useProducts'
import { getErrorMessage } from '@/lib/errors'
import type { Product, ProductDecimal } from '@/types/product'

interface ProductDetailsDialogProps {
  productId: string
  trigger: ReactElement
}

function formatPrice(value: ProductDecimal | null | undefined) {
  if (value === null || value === undefined) {
    return null
  }

  const price = Number(value)
  return Number.isFinite(price) ? `QAR ${price.toFixed(2)}` : null
}

function formatMeasurement(value: ProductDecimal | null | undefined, unit: string) {
  return value === null || value === undefined ? null : `${value} ${unit}`
}

function isPopulated(value: string | number | null | undefined): value is string | number {
  return value !== null && value !== undefined && String(value).trim() !== ''
}

function getProductImages(product: Product) {
  const images = [
    ...(product.imageUrl ? [{ url: product.imageUrl, altText: null }] : []),
    ...(product.images ?? []).map((image) => ({ url: image.url, altText: image.altText })),
  ]

  return images.filter((image, index, allImages) => allImages.findIndex((candidate) => candidate.url === image.url) === index)
}

function getProductSpecs(product: Product) {
  return [
    { label: 'Category', value: product.category?.name },
    { label: 'Brand', value: product.brand },
    { label: 'Latin name', value: product.latinName },
    { label: 'Pot size', value: product.potSize },
    { label: 'Display height', value: product.height },
    { label: 'Unit of measure', value: product.unitOfMeasure },
    { label: 'Shape', value: product.shape },
    { label: 'Origin', value: product.origin },
    { label: 'Color type', value: product.colorType },
    { label: 'Variety', value: product.variety },
    { label: 'Grade', value: product.grade },
    { label: 'Pot type', value: product.potType },
    { label: 'Weight', value: formatMeasurement(product.weightKg, 'kg') },
    { label: 'Length', value: formatMeasurement(product.lengthCm, 'cm') },
    { label: 'Width', value: formatMeasurement(product.widthCm, 'cm') },
    { label: 'Height', value: formatMeasurement(product.heightCm, 'cm') },
  ].filter((spec) => isPopulated(spec.value))
}

function ProductImageGallery({ product }: { product: Product }) {
  const [selectedImageIndex, setSelectedImageIndex] = useState(0)
  const [failedImageUrls, setFailedImageUrls] = useState<Set<string>>(new Set())
  const [isZoomed, setIsZoomed] = useState(false)
  const images = getProductImages(product).filter((image) => !failedImageUrls.has(image.url))
  const selectedImage = images[selectedImageIndex] ?? images[0]

  const handleImageError = (url: string) => {
    setFailedImageUrls((current) => new Set(current).add(url))
    setSelectedImageIndex(0)
  }

  if (images.length === 0) {
    return (
      <div className="flex min-h-56 items-center justify-center rounded-xl border border-dashed border-border bg-background p-6 text-center">
        <div>
          <ImageOff className="mx-auto size-8 text-text-muted" />
          <p className="mt-2 text-sm text-text-secondary">{failedImageUrls.size ? 'Product images could not be loaded.' : 'No product images available.'}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="relative flex min-h-64 items-center justify-center rounded-xl border border-border bg-background p-4 sm:min-h-72">
        {selectedImage ? (
          <button
            type="button"
            className="group relative flex max-h-72 w-full items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
            onClick={() => setIsZoomed(true)}
            aria-label={`Enlarge ${product.name} image`}
          >
            <img
              src={selectedImage.url}
              alt={selectedImage.altText || `${product.name} product image`}
              className="max-h-72 w-full object-contain"
              onError={() => handleImageError(selectedImage.url)}
            />
            <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md border border-border bg-surface-raised/95 px-2 py-1 text-xs font-medium text-text-primary opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              <ZoomIn className="size-3.5" />
              Enlarge
            </span>
          </button>
        ) : null}
      </div>
      {isZoomed && selectedImage ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-6" role="presentation">
          <button
            type="button"
            className="absolute right-6 top-6 rounded-md border border-white/30 bg-black/50 p-2 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black"
            onClick={() => setIsZoomed(false)}
            aria-label="Close enlarged image"
          >
            <X className="size-5" />
          </button>
          <img
            src={selectedImage.url}
            alt={selectedImage.altText || `${product.name} product image`}
            className="max-h-full max-w-full object-contain"
            onError={() => handleImageError(selectedImage.url)}
          />
        </div>
      ) : null}
      {images.length > 1 ? (
        <div className="flex flex-wrap gap-2" aria-label="Product image gallery">
          {images.map((image, index) => (
            <button
              key={image.url}
              type="button"
              className={`flex size-14 items-center justify-center overflow-hidden rounded-lg border bg-background p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 ${index === selectedImageIndex ? 'border-brand-600' : 'border-border'}`}
              onClick={() => setSelectedImageIndex(index)}
              aria-label={`View product image ${index + 1}`}
              aria-pressed={index === selectedImageIndex}
            >
              <img src={image.url} alt="" className="size-full object-cover" onError={() => handleImageError(image.url)} />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function ProductDetailsContent({ product }: { product: Product }) {
  const prices = [
    { label: 'Selling price', value: formatPrice(product.sellingPrice) },
    { label: 'Regular price', value: formatPrice(product.regularPrice) },
  ].filter((price): price is { label: string; value: string } => price.value !== null)
  const specs = getProductSpecs(product)
  const description = product.description?.trim()
  const shortDescription = product.shortDescription?.trim()

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
        <ProductImageGallery product={product} />
        <div className="space-y-4">
          <div>
            <p className="text-xs text-text-muted">SKU {product.sku || 'N/A'}</p>
            <h2 className="mt-1 text-lg font-semibold text-text-primary">{product.name}</h2>
          </div>
          <div className="rounded-lg border border-border bg-background p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Pricing</h3>
            {prices.length > 0 ? (
              <dl className="mt-3 space-y-3">
                {prices.map((price) => (
                  <div key={price.label} className="flex items-center justify-between gap-3">
                    <dt className="text-sm text-text-secondary">{price.label}</dt>
                    <dd className="text-sm font-semibold tabular-nums text-text-primary">{price.value}</dd>
                  </div>
                ))}
              </dl>
            ) : <p className="mt-2 text-sm text-text-muted">Price not available.</p>}
          </div>
        </div>
      </div>

      <section>
        <h3 className="text-base font-semibold text-text-primary">Description</h3>
        {description || shortDescription ? (
          <div className="mt-2 space-y-3 text-sm leading-6 text-text-secondary">
            {description ? <p className="whitespace-pre-line">{description}</p> : null}
            {shortDescription && shortDescription !== description ? <p className="whitespace-pre-line">{shortDescription}</p> : null}
          </div>
        ) : <p className="mt-2 text-sm text-text-muted">No description available.</p>}
      </section>

      <section>
        <h3 className="text-base font-semibold text-text-primary">Specifications</h3>
        {specs.length > 0 ? (
          <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
            {specs.map((spec) => (
              <div key={spec.label} className="min-w-0">
                <dt className="text-xs font-medium text-text-secondary">{spec.label}</dt>
                <dd className="mt-0.5 break-words text-sm text-text-primary">{spec.value}</dd>
              </div>
            ))}
          </dl>
        ) : <p className="mt-2 text-sm text-text-muted">No specifications available.</p>}
      </section>
    </div>
  )
}

export function ProductDetailsDialog({ productId, trigger }: ProductDetailsDialogProps) {
  const [open, setOpen] = useState(false)
  const productQuery = useProduct(open ? productId : '')

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Product details</DialogTitle>
          <DialogDescription>Product information, pricing, images, and specifications.</DialogDescription>
        </DialogHeader>

        {productQuery.isLoading ? (
          <div className="space-y-3" role="status" aria-live="polite">
            <div className="h-64 animate-pulse rounded-xl border border-border bg-background" />
            <div className="h-5 w-2/3 animate-pulse rounded bg-background" />
            <div className="h-20 animate-pulse rounded-xl border border-border bg-background" />
            <span className="sr-only">Loading product details</span>
          </div>
        ) : productQuery.isError ? (
          <p className="rounded-lg border border-error/30 bg-error/5 px-3 py-2 text-sm text-error" role="alert">
            {getErrorMessage(productQuery.error, { context: 'load' })}
          </p>
        ) : productQuery.data ? (
          <ProductDetailsContent product={productQuery.data} />
        ) : (
          <p className="text-sm text-text-secondary">Product details are unavailable.</p>
        )}
      </DialogContent>
    </Dialog>
  )
}
