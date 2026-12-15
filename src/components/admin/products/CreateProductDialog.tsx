import { zodResolver } from '@hookform/resolvers/zod'
import { AlertCircle, CheckCircle2, ImagePlus, Loader2, RotateCcw, X } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'

import { DialogFormActions } from '@/components/shared/DialogFormActions'
import { FormField } from '@/components/shared/FormField'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useCategories } from '@/hooks/useCategories'
import { useUploadStagedInventoryImage } from '@/hooks/useInventoryWorkbook'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { useCreateProduct, useProducts } from '@/hooks/useProducts'
import { getErrorMessage } from '@/lib/errors'
import { parseOptionalNumberInput, validateProductImage } from '@/lib/productEdit'
import { createProductSchema, type CreateProductFormValues } from '@/lib/validators'

const POT_SIZE_OPTIONS = ['Up to 15 cm', '16–20 cm', '21–25 cm', '26–30 cm', '31–40 cm', '41 cm+']
const HEIGHT_OPTIONS = ['Up to 30 cm', '31–60 cm', '61–90 cm', '91–120 cm', '121–150 cm', '151 cm+']
const CREATE_PRODUCT_DEFAULTS: CreateProductFormValues = {
  name: '', sku: '', categoryId: '', latinName: '', potSize: '', height: '', colorType: '', variety: '', grade: '',
  supplierName: '', unitOfMeasure: 'Each', totalQuantity: 0, costPrice: null, regularPrice: 0, imageUrl: '', images: [],
  substituteProductIds: [], published: true, featured: false, catalogVisibility: 'visible',
}
type SafeCreateProductDraft = Partial<Omit<CreateProductFormValues, 'imageUrl' | 'images' | 'substituteProductIds'>>
const createProductTextFields = ['name', 'sku', 'categoryId', 'latinName', 'potSize', 'height', 'colorType', 'variety', 'grade', 'supplierName', 'unitOfMeasure'] as const

function validateCreateProductDraft(value: unknown): SafeCreateProductDraft | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as Record<string, unknown>
  const safe: Record<string, unknown> = {}
  for (const field of createProductTextFields) if (typeof candidate[field] === 'string') safe[field] = candidate[field]
  for (const field of ['totalQuantity', 'regularPrice'] as const) if (typeof candidate[field] === 'number' && Number.isFinite(candidate[field])) safe[field] = candidate[field]
  if (candidate.costPrice === null || typeof candidate.costPrice === 'number' && Number.isFinite(candidate.costPrice)) safe.costPrice = candidate.costPrice
  for (const field of ['published', 'featured'] as const) if (typeof candidate[field] === 'boolean') safe[field] = candidate[field]
  if (candidate.catalogVisibility === 'visible' || candidate.catalogVisibility === 'hidden') safe.catalogVisibility = candidate.catalogVisibility
  return Object.keys(safe).length ? safe as SafeCreateProductDraft : null
}

interface CreateProductDialogProps {
  onCreate?: () => void
  /** Store keepers create catalogue entries without prices or opening stock quantities. */
  canEditPricing?: boolean
  children: React.ReactNode
}

type ImageUploadStatus = 'queued' | 'uploading' | 'processing' | 'uploaded' | 'failed'

interface SelectedImage {
  file: File
  previewUrl: string
  status: ImageUploadStatus
  progress: number | null
  imageUrl?: string
  error?: string
}

function ImagePreview({ src, label, onRemove }: { src: string; label: string; onRemove: () => void }) {
  return (
    <div className="relative aspect-square overflow-hidden rounded-lg border border-border bg-background">
      <img src={src} alt={label} className="size-full object-cover outline outline-1 outline-black/10" />
      <Button
        type="button"
        variant="secondary"
        size="icon"
        className="absolute right-1 top-1 size-7"
        aria-label={`Remove ${label}`}
        onClick={onRemove}
      >
        <X className="size-3.5" />
      </Button>
    </div>
  )
}

function SelectedImagePreview({
  image,
  onRemove,
  onRetry,
}: {
  image: SelectedImage
  onRemove: () => void
  onRetry: () => void
}) {
  const isUploading = image.status === 'uploading'
  const isProcessing = image.status === 'processing'

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-background">
      <div className="relative aspect-square">
        <img src={image.previewUrl} alt={image.file.name} className="size-full object-cover outline outline-1 outline-black/10" />
        <Button
          type="button"
          variant="secondary"
          size="icon"
          className="absolute right-1 top-1 size-7"
          aria-label={`Remove ${image.file.name}`}
          disabled={isUploading || isProcessing}
          onClick={onRemove}
        >
          <X className="size-3.5" />
        </Button>
      </div>
      <div className="space-y-1.5 border-t border-border px-2 py-2 text-xs">
        <p className="truncate font-medium text-text-primary" title={image.file.name}>{image.file.name}</p>
        {image.status === 'queued' ? <p className="text-text-secondary">Queued for upload</p> : null}
        {isUploading ? (
          <>
            <p className="text-text-secondary">Uploading{image.progress === null ? '…' : ` ${image.progress}%`}</p>
            <progress
              className="h-1.5 w-full accent-brand-600"
              aria-label={`${image.file.name} upload progress`}
              value={image.progress ?? undefined}
              max={100}
            />
          </>
        ) : null}
        {isProcessing ? (
          <>
            <p className="flex items-center gap-1 text-text-secondary"><Loader2 className="size-3 animate-spin" aria-hidden="true" /> Processing in WordPress…</p>
            <progress className="h-1.5 w-full accent-brand-600" aria-label={`${image.file.name} processing in WordPress`} />
          </>
        ) : null}
        {image.status === 'uploaded' ? <p className="flex items-center gap-1 text-brand-700"><CheckCircle2 className="size-3" aria-hidden="true" /> Uploaded</p> : null}
        {image.status === 'failed' ? (
          <div className="space-y-1">
            <p className="flex items-start gap-1 text-error"><AlertCircle className="mt-0.5 size-3 shrink-0" aria-hidden="true" /><span>{image.error ?? 'Upload failed.'}</span></p>
            <Button type="button" variant="ghost" size="sm" className="h-6 px-1 text-xs" onClick={onRetry}><RotateCcw className="size-3" /> Retry</Button>
          </div>
        ) : null}
      </div>
    </div>
  )
}

export function CreateProductDialog({ onCreate, canEditPricing = true, children }: CreateProductDialogProps) {
  const [draft, setDraft, clearDraft, draftRestored] = usePageSessionState<SafeCreateProductDraft | null>('product-create-draft', null, true, validateCreateProductDraft)
  const [open, setOpen] = useState(draftRestored && Boolean(draft))
  const draftApplied = useRef(false)
  const [selectedImages, setSelectedImages] = useState<SelectedImage[]>([])
  const [newImageUrl, setNewImageUrl] = useState('')
  const [imageError, setImageError] = useState<string | null>(null)
  const [uploadAnnouncement, setUploadAnnouncement] = useState('')
  const categoriesQuery = useCategories()
  const productsQuery = useProducts()
  const createProductMutation = useCreateProduct()
  const uploadImageMutation = useUploadStagedInventoryImage()

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    control,
    formState: { errors },
  } = useForm<CreateProductFormValues>({
    resolver: zodResolver(createProductSchema),
    defaultValues: CREATE_PRODUCT_DEFAULTS,
  })
  const watchedDraftValues = useWatch({ control })

  useEffect(() => {
    if (!draftRestored || !draft || draftApplied.current) return
    const safeDraft = canEditPricing ? draft : { ...draft, totalQuantity: undefined, costPrice: undefined, regularPrice: undefined }
    reset({ ...CREATE_PRODUCT_DEFAULTS, ...safeDraft }, { keepDefaultValues: true })
    draftApplied.current = true
  }, [canEditPricing, draft, draftRestored, reset])

  useEffect(() => {
    if (!open) return
    const safe = validateCreateProductDraft(watchedDraftValues)
    const draftValues = safe && !canEditPricing
      ? Object.fromEntries(Object.entries(safe).filter(([field]) => !['totalQuantity', 'costPrice', 'regularPrice'].includes(field))) as SafeCreateProductDraft
      : safe
    const hasChanges = draftValues && Object.entries(draftValues).some(([field, value]) => !Object.is(value, CREATE_PRODUCT_DEFAULTS[field as keyof CreateProductFormValues]))
    if (!hasChanges) {
      if (draft !== null) clearDraft()
      return
    }
    if (JSON.stringify(draft) !== JSON.stringify(draftValues)) setDraft(draftValues)
  }, [canEditPricing, clearDraft, draft, open, setDraft, watchedDraftValues])

  const categoryId = useWatch({ control, name: 'categoryId' }) ?? ''
  const imageUrls = useWatch({ control, name: 'images' }) ?? []
  const substituteProductIds = useWatch({ control, name: 'substituteProductIds' }) ?? []
  const catalogVisibility = useWatch({ control, name: 'catalogVisibility' }) ?? 'visible'
  const isBusy = createProductMutation.isPending || uploadImageMutation.isPending

  const clearSelectedImages = () => {
    selectedImages.forEach((image) => URL.revokeObjectURL(image.previewUrl))
    setSelectedImages([])
  }

  const updateSelectedImage = (previewUrl: string, update: Partial<SelectedImage>) => {
    setSelectedImages((current) => current.map((image) => image.previewUrl === previewUrl ? { ...image, ...update } : image))
  }

  const uploadSelectedImage = async (image: SelectedImage) => {
    updateSelectedImage(image.previewUrl, { status: 'uploading', progress: 0, error: undefined })
    setUploadAnnouncement(`Uploading ${image.file.name}.`)

    try {
      const { imageUrl } = await uploadImageMutation.mutateAsync({
        image: image.file,
        onProgress: ({ loaded, total, progress }) => {
          const nextProgress = total ? Math.min(100, Math.round((loaded / total) * 100)) : progress === undefined ? null : Math.min(100, Math.round(progress * 100))
          updateSelectedImage(image.previewUrl, {
            status: nextProgress === 100 ? 'processing' : 'uploading',
            progress: nextProgress,
          })
          if (nextProgress === 25 || nextProgress === 50 || nextProgress === 75) {
            setUploadAnnouncement(`${image.file.name} ${nextProgress}% uploaded.`)
          }
        },
      })
      updateSelectedImage(image.previewUrl, { status: 'uploaded', progress: 100, imageUrl })
      setUploadAnnouncement(`${image.file.name} uploaded.`)
      return imageUrl
    } catch (error) {
      const message = getErrorMessage(error, { context: 'create', fallback: 'Upload failed.' })
      updateSelectedImage(image.previewUrl, { status: 'failed', progress: null, error: message })
      setUploadAnnouncement(`${image.file.name} failed to upload.`)
      throw error
    }
  }

  const retrySelectedImage = async (image: SelectedImage) => {
    try {
      await uploadSelectedImage(image)
    } catch {
      // The image card shows the failure and keeps the retry action available.
    }
  }

  const resetDialog = () => {
    clearSelectedImages()
    setNewImageUrl('')
    setImageError(null)
    setUploadAnnouncement('')
    reset()
  }

  const closeDialog = () => {
    if (isBusy) return
    resetDialog()
    clearDraft()
    setOpen(false)
  }

  const addImageUrl = () => {
    const url = newImageUrl.trim()
    if (!/^https?:\/\//i.test(url)) {
      setImageError('Enter an HTTP or HTTPS image URL.')
      return
    }
    if (imageUrls.some((image) => image.url === url)) {
      setImageError('This image has already been added.')
      return
    }
    if (imageUrls.length + selectedImages.length >= 8) {
      setImageError('Add up to 8 images.')
      return
    }
    setValue('images', [...imageUrls, { url }], { shouldDirty: true, shouldValidate: true })
    setNewImageUrl('')
    setImageError(null)
  }

  const addFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    if (files.length === 0) return
    const invalid = files.map(validateProductImage).find(Boolean)
    if (invalid) {
      setImageError(invalid)
      event.target.value = ''
      return
    }
    if (imageUrls.length + selectedImages.length + files.length > 8) {
      setImageError('Add up to 8 images.')
      event.target.value = ''
      return
    }
    setSelectedImages((current) => [...current, ...files.map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
      status: 'queued' as const,
      progress: null,
    }))])
    setImageError(null)
    event.target.value = ''
  }

  const onSubmit = async (values: CreateProductFormValues) => {
    try {
      const uploadedImages = selectedImages
        .filter((image) => image.imageUrl)
        .map((image) => ({ url: image.imageUrl! }))
      for (const image of selectedImages.filter((selectedImage) => !selectedImage.imageUrl)) {
        uploadedImages.push({ url: await uploadSelectedImage(image) })
      }
      const images = [...values.images, ...uploadedImages]
      const optional = {
        latinName: values.latinName.trim() || undefined,
        potSize: values.potSize.trim() || undefined,
        height: values.height.trim() || undefined,
        colorType: values.colorType.trim() || undefined,
        variety: values.variety.trim() || undefined,
        grade: values.grade.trim() || undefined,
        supplierName: values.supplierName.trim() || undefined,
        images: images.length ? images : undefined,
        substituteProductIds: values.substituteProductIds.length ? values.substituteProductIds : undefined,
      }

      await createProductMutation.mutateAsync({
        name: values.name.trim(),
        sku: values.sku.trim(),
        categoryId: values.categoryId,
        unitOfMeasure: values.unitOfMeasure.trim(),
        ...(canEditPricing
          ? {
              totalQuantity: values.totalQuantity,
              regularPrice: values.regularPrice,
              costPrice: values.costPrice,
            }
          : {}),
        published: values.published,
        featured: values.featured,
        catalogVisibility: values.catalogVisibility,
        ...optional,
      })

      toast.success('Product created.')
      resetDialog()
      clearDraft()
      setOpen(false)
      onCreate?.()
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'create' }))
    }
  }

  const products = (productsQuery.data ?? []).filter((product) => product.isActive)
  const isLoading = categoriesQuery.isLoading || productsQuery.isLoading
  const loadError = categoriesQuery.error ?? productsQuery.error

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => (nextOpen ? setOpen(true) : closeDialog())}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Create product</DialogTitle>
          <DialogDescription>Start with the product identity and pricing. Add plant details, images, and online visibility when available.</DialogDescription>
        </DialogHeader>

        {isLoading ? <p className="text-sm text-text-secondary">Loading product options...</p> : null}
        {loadError ? <p className="rounded-lg border border-error/30 bg-error/5 px-3 py-2 text-sm text-error" role="alert">{getErrorMessage(loadError, { context: 'load' })}</p> : null}

        {!isLoading && !loadError ? (
          <form className="space-y-7" onSubmit={handleSubmit(onSubmit)}>
            <section className="space-y-4" aria-labelledby="product-identity-heading">
              <div>
                <h3 id="product-identity-heading" className="text-base font-semibold text-text-primary">Identity and stock</h3>
                <p className="mt-1 text-sm text-text-secondary">The minimum information needed to identify and stock a product.</p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <FormField htmlFor="create-product-name" label="Common name" error={errors.name?.message}>
                  <Input id="create-product-name" placeholder="e.g. Areca palm" disabled={isBusy} aria-invalid={Boolean(errors.name)} {...register('name')} />
                </FormField>
                <FormField htmlFor="create-product-sku" label="SKU" error={errors.sku?.message}>
                  <Input id="create-product-sku" placeholder="e.g. PAL-ARECA-120" disabled={isBusy} aria-invalid={Boolean(errors.sku)} {...register('sku')} />
                </FormField>
                <FormField htmlFor="create-product-latin-name" label="Botanical name (optional)" error={errors.latinName?.message}>
                  <Input id="create-product-latin-name" placeholder="e.g. Dypsis lutescens" disabled={isBusy} {...register('latinName')} />
                </FormField>
                <FormField htmlFor="create-product-category" label="Category" error={errors.categoryId?.message}>
                  <Select value={categoryId} onValueChange={(value) => setValue('categoryId', value, { shouldDirty: true, shouldValidate: true })} disabled={isBusy}>
                    <SelectTrigger id="create-product-category" aria-invalid={Boolean(errors.categoryId)}><SelectValue placeholder="Select a category" /></SelectTrigger>
                    <SelectContent>{categoriesQuery.data?.map((category) => <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>)}</SelectContent>
                  </Select>
                </FormField>
                {canEditPricing ? (
                  <FormField htmlFor="create-product-opening-stock" label="Opening quantity" error={errors.totalQuantity?.message}>
                    <Input id="create-product-opening-stock" type="number" min="0" step="0.001" disabled={isBusy} aria-invalid={Boolean(errors.totalQuantity)} {...register('totalQuantity', { valueAsNumber: true })} />
                  </FormField>
                ) : null}
                <FormField htmlFor="create-product-unit" label="Unit of measure" error={errors.unitOfMeasure?.message}>
                  <Input id="create-product-unit" list="product-units" disabled={isBusy} {...register('unitOfMeasure')} />
                  <datalist id="product-units"><option value="Each" /><option value="Pot" /><option value="Tray" /><option value="Bag" /><option value="kg" /></datalist>
                </FormField>
              </div>
            </section>

            <section className="border-t border-border pt-6" aria-labelledby="plant-specification-heading">
              <div className="mb-4"><h3 id="plant-specification-heading" className="text-base font-semibold text-text-primary">Plant specification</h3><p className="mt-1 text-sm text-text-secondary">Optional for plants; leave blank for materials such as mulch or fertilizer.</p></div>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                <FormField htmlFor="create-product-pot-size" label="Pot size" error={errors.potSize?.message}><Input id="create-product-pot-size" list="pot-size-options" placeholder="Select or enter a custom size" disabled={isBusy} {...register('potSize')} /><datalist id="pot-size-options">{POT_SIZE_OPTIONS.map((option) => <option key={option} value={option} />)}</datalist></FormField>
                <FormField htmlFor="create-product-height" label="Height range" error={errors.height?.message}><Input id="create-product-height" list="height-options" placeholder="Select or enter a custom range" disabled={isBusy} {...register('height')} /><datalist id="height-options">{HEIGHT_OPTIONS.map((option) => <option key={option} value={option} />)}</datalist></FormField>
                <FormField htmlFor="create-product-color" label="Color (optional)" error={errors.colorType?.message}><Input id="create-product-color" disabled={isBusy} {...register('colorType')} /></FormField>
                <FormField htmlFor="create-product-variety" label="Variety (optional)" error={errors.variety?.message}><Input id="create-product-variety" disabled={isBusy} {...register('variety')} /></FormField>
                <FormField htmlFor="create-product-grade" label="Grade (optional)" error={errors.grade?.message}><Input id="create-product-grade" disabled={isBusy} {...register('grade')} /></FormField>
              </div>
            </section>

            <section className="border-t border-border pt-6" aria-labelledby="commercial-heading">
              <div className="mb-4"><h3 id="commercial-heading" className="text-base font-semibold text-text-primary">Commercial details</h3><p className="mt-1 text-sm text-text-secondary">{canEditPricing ? 'Prices are in QAR. ' : 'Prices are managed by administrators. '}Supplier and substitutes are optional.</p></div>
              <div className="grid gap-4 md:grid-cols-2">
                <FormField htmlFor="create-product-supplier" label="Supplier (optional)" error={errors.supplierName?.message}><Input id="create-product-supplier" disabled={isBusy} {...register('supplierName')} /></FormField>
                {canEditPricing ? (
                  <>
                    <FormField htmlFor="create-product-cost-price" label="Cost price (QAR, optional)" error={errors.costPrice?.message}><Input id="create-product-cost-price" type="number" min="0" step="0.01" placeholder="0.00" disabled={isBusy} {...register('costPrice', { setValueAs: parseOptionalNumberInput })} /></FormField>
                    <FormField htmlFor="create-product-selling-price" label="Selling price (QAR)" error={errors.regularPrice?.message}><Input id="create-product-selling-price" type="number" min="0" step="0.01" disabled={isBusy} aria-invalid={Boolean(errors.regularPrice)} {...register('regularPrice', { valueAsNumber: true })} /></FormField>
                  </>
                ) : null}
                <FormField htmlFor="create-product-substitutes" label="Substitute products (optional)" hint="Hold Ctrl or Command to select more than one product." error={errors.substituteProductIds?.message}>
                  <select id="create-product-substitutes" multiple value={substituteProductIds} disabled={isBusy} onChange={(event) => setValue('substituteProductIds', Array.from(event.target.selectedOptions, (option) => option.value), { shouldDirty: true, shouldValidate: true })} className="min-h-28 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-text-primary focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600">
                    {products.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>)}
                  </select>
                </FormField>
              </div>
            </section>

            <section className="border-t border-border pt-6" aria-labelledby="media-heading">
              <div className="mb-4"><h3 id="media-heading" className="text-base font-semibold text-text-primary">Product images</h3><p className="mt-1 text-sm text-text-secondary">Add up to 8 images. The first image is used as the primary product image.</p></div>
              <div className="grid gap-4 md:grid-cols-[1fr_auto]">
                <FormField htmlFor="create-product-image-url" label="Image URL (optional)" error={imageError ?? errors.images?.message}>
                  <Input id="create-product-image-url" value={newImageUrl} onChange={(event) => setNewImageUrl(event.target.value)} placeholder="https://example.com/product.jpg" disabled={isBusy} />
                </FormField>
                <Button type="button" variant="secondary" className="self-end" disabled={isBusy} onClick={addImageUrl}>Add URL</Button>
              </div>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-background px-4 py-6 text-sm font-medium text-text-secondary hover:bg-surface">
                <ImagePlus className="size-4" /> Add image files
                <Input className="sr-only" type="file" multiple accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" disabled={isBusy} onChange={addFiles} />
              </label>
              {imageUrls.length || selectedImages.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{imageUrls.map((image, index) => <ImagePreview key={image.url} src={image.url} label={`image ${index + 1}`} onRemove={() => setValue('images', imageUrls.filter((_, imageIndex) => imageIndex !== index), { shouldDirty: true, shouldValidate: true })} />)}{selectedImages.map((image) => <SelectedImagePreview key={image.previewUrl} image={image} onRemove={() => { URL.revokeObjectURL(image.previewUrl); setSelectedImages((current) => current.filter((selectedImage) => selectedImage.previewUrl !== image.previewUrl)) }} onRetry={() => void retrySelectedImage(image)} />)}</div> : null}
              <p className="sr-only" aria-live="polite">{uploadAnnouncement}</p>
            </section>

            <section className="border-t border-border pt-6" aria-labelledby="online-heading">
              <div className="mb-4"><h3 id="online-heading" className="text-base font-semibold text-text-primary">Online catalogue</h3><p className="mt-1 text-sm text-text-secondary">These settings are sent to WordPress after the product is saved.</p></div>
              <div className="grid gap-4 md:grid-cols-2">
                <FormField htmlFor="create-product-visibility" label="Catalog visibility" error={errors.catalogVisibility?.message}>
                  <Select value={catalogVisibility} onValueChange={(value) => setValue('catalogVisibility', value as 'visible' | 'hidden', { shouldDirty: true })} disabled={isBusy}><SelectTrigger id="create-product-visibility"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="visible">Visible in catalog</SelectItem><SelectItem value="hidden">Hidden from catalog</SelectItem></SelectContent></Select>
                </FormField>
                <div className="space-y-3 pt-7 text-sm text-text-primary"><label className="flex items-center gap-2"><input type="checkbox" disabled={isBusy} {...register('published')} /> Visible on website</label><label className="flex items-center gap-2"><input type="checkbox" disabled={isBusy} {...register('featured')} /> Feature this product online</label></div>
              </div>
            </section>

            <DialogFormActions isSubmitting={isBusy} submitLabel="Create product" submittingLabel={uploadImageMutation.isPending ? 'Uploading images...' : 'Creating product...'} onCancel={closeDialog} />
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
