import { useEffect, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch, type SubmitErrorHandler } from 'react-hook-form'
import { Box, Image, Info, Package, Settings, Tag } from 'lucide-react'
import { toast } from 'sonner'

import { ProductDraftPreview, ProductEditImages } from './ProductEditImages'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { DialogFormActions } from '@/components/shared/DialogFormActions'
import { FormField } from '@/components/shared/FormField'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useCategories } from '@/hooks/useCategories'
import { useProduct, useRetryProductWordPressSync, useUpdateProduct, useVerifyProductGallery } from '@/hooks/useProducts'
import { useUploadGalleryImage } from '@/hooks/useInventoryWorkbook'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { getErrorMessage } from '@/lib/errors'
import { buildUpdateProductPayload, getFirstInvalidProductField, getProductEditDefaults, getProductEditSection, hasProductChanges, parseOptionalNumberInput, productEditSections, validateProductImage, type ProductEditSection } from '@/lib/productEdit'
import { getProductImageDrafts, hasProductGalleryChanges, MAX_PRODUCT_IMAGES, prepareProductGallery, type CachedProductUpload, type ProductImageDraft } from '@/lib/productEditGallery'
import { updateProductSchema, type UpdateProductFormValues } from '@/lib/validators'
import type { Product } from '@/types/product'

interface EditProductDialogProps {
  open: boolean
  productId: string
  /** Store keepers edit catalogue fields but never prices. */
  canEditPricing?: boolean
  onOpenChange: (open: boolean) => void
}
const sectionIcons = [Box, Image, Info, Package, Tag, Settings]
const controlClass = 'flex min-h-10 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-text-primary focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-50'
const formatPrice = (value: number | string | null | undefined) => {
  if (value === null || value === undefined) return '—'
  const price = Number(value)
  return Number.isFinite(price) ? `QAR ${price.toFixed(2)}` : '—'
}
const errorCode = (error: unknown) => typeof error === 'object' && error !== null && 'response' in error
  ? (error as { response?: { data?: { code?: string } } }).response?.data?.code : undefined

type SafeProductEditValues = Partial<Omit<UpdateProductFormValues, 'imageUrl'>>
type SafeProductImageDraft = Pick<ProductImageDraft, 'id' | 'url' | 'name'> & Partial<Pick<ProductImageDraft, 'key'>>
type StoredProductEditDraft = { productId: string; expectedUpdatedAt: string; values: SafeProductEditValues; section: ProductEditSection; images?: SafeProductImageDraft[]; filesOmitted?: boolean; galleryRevision: number }
const productEditTextFields = ['name', 'sku', 'categoryId', 'slug', 'description', 'shortDescription', 'latinName', 'potSize', 'height', 'unitOfMeasure', 'shape', 'origin', 'colorType', 'potType', 'tags', 'brand', 'attributesJson', 'metaJson', 'purchaseNote', 'shippingClass'] as const
const productEditNumberFields = ['regularPrice', 'salePrice', 'lowStockAmount', 'weightKg', 'lengthCm', 'widthCm', 'heightCm', 'position'] as const

function validateProductEditValues(value: unknown, canEditPricing = true): SafeProductEditValues | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as Record<string, unknown>
  const safe: Record<string, unknown> = {}
  for (const field of productEditTextFields) if (typeof candidate[field] === 'string') safe[field] = candidate[field]
  for (const field of productEditNumberFields) {
    if (!canEditPricing && (field === 'regularPrice' || field === 'salePrice')) continue
    if (field === 'regularPrice' ? typeof candidate[field] === 'number' && Number.isFinite(candidate[field]) : candidate[field] === null || typeof candidate[field] === 'number' && Number.isFinite(candidate[field])) safe[field] = candidate[field]
  }
  for (const field of ['backordersAllowed', 'published', 'featured', 'allowReviews'] as const) if (typeof candidate[field] === 'boolean') safe[field] = candidate[field]
  if (candidate.catalogVisibility === 'visible' || candidate.catalogVisibility === 'hidden' || candidate.catalogVisibility === '__default__') safe.catalogVisibility = candidate.catalogVisibility
  if (typeof candidate.expectedUpdatedAt === 'string') safe.expectedUpdatedAt = candidate.expectedUpdatedAt
  return safe as SafeProductEditValues
}

function validateStoredProductEditDraft(value: unknown): StoredProductEditDraft | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as Partial<StoredProductEditDraft>
  const sectionIsValid = productEditSections.some((entry) => entry.id === candidate.section)
  if (typeof candidate.productId !== 'string' || typeof candidate.expectedUpdatedAt !== 'string' || !sectionIsValid || !Number.isSafeInteger(candidate.galleryRevision) || (candidate.galleryRevision ?? -1) < 0) return null
  const values = validateProductEditValues(candidate.values)
  if (!values) return null
  if (candidate.images !== undefined && (!Array.isArray(candidate.images) || candidate.images.length > MAX_PRODUCT_IMAGES || candidate.images.some((image) => {
    if (!image || typeof image !== 'object' || typeof image.id !== 'string' || typeof image.url !== 'string' || typeof image.name !== 'string' || image.key !== undefined && typeof image.key !== 'string') return true
    try { const url = new URL(image.url); return url.protocol !== 'http:' && url.protocol !== 'https:' } catch { return true }
  }))) return null
  const images = candidate.images?.map(({ id, key, url, name }) => ({ id, ...(key ? { key } : {}), url, name }))
  return {
    productId: candidate.productId,
    expectedUpdatedAt: candidate.expectedUpdatedAt,
    values,
    section: candidate.section as ProductEditSection,
    ...(images ? { images } : {}),
    ...(candidate.filesOmitted === true ? { filesOmitted: true } : {}),
    galleryRevision: candidate.galleryRevision as number,
  }
}

export function EditProductDialog({ open, productId, canEditPricing = true, onOpenChange }: EditProductDialogProps) {
  const productQuery = useProduct(productId)
  const categoriesQuery = useCategories()
  const updateMutation = useUpdateProduct()
  const uploadMutation = useUploadGalleryImage()
  const verifyMutation = useVerifyProductGallery()
  const retrySyncMutation = useRetryProductWordPressSync()
  const [storedDraft, setStoredDraft, clearStoredDraft, storedDraftRestored] = usePageSessionState<StoredProductEditDraft | null>(`product-edit-draft:${productId}`, null, true, validateStoredProductEditDraft)
  const resettingDraft = useRef(false)
  const [defaults, setDefaults] = useState<UpdateProductFormValues | null>(null)
  const [section, setSection] = useState<ProductEditSection>('general')
  const [images, setImages] = useState<ProductImageDraft[]>([])
  const [baselineImages, setBaselineImages] = useState<ProductImageDraft[]>([])
  const [galleryRevision, setGalleryRevision] = useState(0)
  const [galleryReady, setGalleryReady] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({})
  const [uploaded, setUploaded] = useState<Set<string>>(new Set())
  const [uploadingId, setUploadingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [reloadConfirmOpen, setReloadConfirmOpen] = useState(false)
  const [reloadError, setReloadError] = useState<string | null>(null)
  const initialized = useRef(false)
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const stagedImages = useRef(new Map<File, CachedProductUpload>())
  const previewUrls = useRef(new Set<string>())
  const saveLock = useRef(false)
  const { register, handleSubmit, reset, setValue, setFocus, control, formState: { errors, isDirty } } = useForm<UpdateProductFormValues>({
    resolver: zodResolver(updateProductSchema), mode: 'onSubmit', shouldFocusError: false,
  })
  const watchedValues = useWatch({ control })

  const resetGallery = (product: Product) => {
    const drafts = getProductImageDrafts(product)
    setImages(drafts)
    setBaselineImages(drafts)
    setGalleryRevision(product.galleryRevision ?? 0)
    setGalleryReady(!product.woocommerceId || product.galleryHydrationStatus === 'COMPLETE')
    setUploadError(null)
    setUploadErrors({})
    setUploaded(new Set())
    stagedImages.current.clear()
    for (const url of previewUrls.current) URL.revokeObjectURL(url)
    previewUrls.current.clear()
  }

  useEffect(() => () => {
    for (const url of previewUrls.current) URL.revokeObjectURL(url)
  }, [])

  useEffect(() => {
    if (!open) {
      initialized.current = false
      setDefaults(null)
      setImages([])
      setBaselineImages([])
      setSection('general')
      setUploadError(null)
      setUploadErrors({})
      setConflict(false)
      setDiscardOpen(false)
      setReloadConfirmOpen(false)
      setReloadError(null)
      stagedImages.current.clear()
      for (const url of previewUrls.current) URL.revokeObjectURL(url)
      previewUrls.current.clear()
      reset()
      return
    }
    if (initialized.current || productQuery.isFetching || categoriesQuery.isLoading || !productQuery.data || !categoriesQuery.data) return
    const initialValues = getProductEditDefaults(productQuery.data, productQuery.data.salePrice ?? null)
    const savedDraft = storedDraftRestored && storedDraft?.productId === productId ? storedDraft : null
    resettingDraft.current = true
    reset(initialValues)
    resetGallery(productQuery.data)
    if (savedDraft) {
      const expectedUpdatedAt = savedDraft.expectedUpdatedAt
      const safeValues = validateProductEditValues(savedDraft.values, canEditPricing) ?? {}
      reset({ ...initialValues, ...safeValues, expectedUpdatedAt }, { keepDefaultValues: true })
      setDefaults({ ...initialValues, expectedUpdatedAt })
      setSection(savedDraft.section)
      if (savedDraft.images) setImages(savedDraft.images)
      if (savedDraft.filesOmitted) setUploadError('Selected image files are not retained after leaving this page. Add them again before saving the gallery.')
      setGalleryRevision(savedDraft.galleryRevision)
    } else setDefaults(initialValues)
    queueMicrotask(() => { resettingDraft.current = false })
    initialized.current = true
  }, [canEditPricing, open, productId, productQuery.data, productQuery.isFetching, categoriesQuery.data, categoriesQuery.isLoading, reset, storedDraft, storedDraftRestored])

  const currentUpdatedAt = productQuery.data?.updatedAt
  useEffect(() => {
    if (defaults && currentUpdatedAt && currentUpdatedAt !== defaults.expectedUpdatedAt) setConflict(true)
  }, [currentUpdatedAt, defaults])

  const galleryDirty = hasProductGalleryChanges(images, baselineImages)
  const dirty = isDirty || galleryDirty
  useEffect(() => {
    if (!open || !defaults || resettingDraft.current) return
    const values = validateProductEditValues(watchedValues, canEditPricing)
    if (!values) return
    const hasFormChanges = Object.entries(values).some(([field, value]) => field !== 'expectedUpdatedAt' && !Object.is(value, defaults[field as keyof UpdateProductFormValues]))
    if (!hasFormChanges && !galleryDirty) {
      clearStoredDraft()
      return
    }
    const filesOmitted = images.some((image) => Boolean(image.file))
    const storedImages = galleryDirty && !filesOmitted
      ? images.map(({ id, key, url, name }) => ({ id, ...(key ? { key } : {}), url, name }))
      : undefined
    setStoredDraft({
      productId,
      expectedUpdatedAt: defaults.expectedUpdatedAt,
      values,
      section,
      ...(storedImages ? { images: storedImages } : {}),
      ...(filesOmitted ? { filesOmitted: true } : {}),
      galleryRevision,
    })
  }, [canEditPricing, clearStoredDraft, defaults, galleryDirty, galleryRevision, images, open, productId, section, setStoredDraft, watchedValues])
  const isSaving = saving || updateMutation.isPending || uploadMutation.isPending || verifyMutation.isPending
  const disabled = isSaving || !defaults
  const closeEditor = () => {
    const returnFocus = returnFocusRef.current
    clearStoredDraft()
    onOpenChange(false)
    window.requestAnimationFrame(() => { if (returnFocus?.isConnected) returnFocus.focus() })
  }
  const requestClose = () => {
    if (saveLock.current || isSaving) return
    if (dirty) setDiscardOpen(true)
    else closeEditor()
  }
  const goToSection = (next: ProductEditSection, focus = true) => {
    setSection(next)
    window.requestAnimationFrame(() => {
      if (contentRef.current) contentRef.current.scrollTop = 0
      if (focus) document.getElementById(`edit-${next}-heading`)?.focus({ preventScroll: true })
    })
  }
  const onInvalid: SubmitErrorHandler<UpdateProductFormValues> = (formErrors) => {
    const field = getFirstInvalidProductField(Object.keys(formErrors)) as keyof UpdateProductFormValues | undefined
    if (!field) return
    goToSection(getProductEditSection(field), false)
    window.requestAnimationFrame(() => {
      if (field === 'imageUrl') {
        const input = document.getElementById('edit-gallery-url')
        const details = input?.closest('details')
        if (details) details.open = true
        input?.focus()
      } else setFocus(field)
    })
  }
  const changeImages = (next: ProductImageDraft[]) => {
    for (const image of images) {
      if (image.file && !next.some((candidate) => candidate.id === image.id)) {
        URL.revokeObjectURL(image.url)
        previewUrls.current.delete(image.url)
      }
    }
    setImages(next)
    const remainingIds = new Set(next.map((image) => image.id))
    setUploadErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([id]) => remainingIds.has(id))))
    setUploaded((previous) => new Set([...previous].filter((id) => remainingIds.has(id))))
    setValue('imageUrl', next[0]?.file ? '' : next[0]?.url ?? '', { shouldDirty: false, shouldValidate: Boolean(errors.imageUrl) })
    setUploadError(null)
  }
  const addFiles = (files: File[]) => {
    if (!files.length) return
    if (files.length + images.length > MAX_PRODUCT_IMAGES) { setUploadError(`Add up to ${MAX_PRODUCT_IMAGES} images. Remove an image before adding more.`); return }
    for (const file of files) {
      const message = validateProductImage(file)
      if (message) { setUploadError(`${file.name}: ${message}`); return }
    }
    changeImages([...images, ...files.map((file) => {
      const url = URL.createObjectURL(file)
      previewUrls.current.add(url)
      return { id: crypto.randomUUID(), clientOperationId: crypto.randomUUID(), file, url, name: file.name }
    })])
  }
  const uploadImage = async (image: ProductImageDraft & { file: File }) => {
    setUploadingId(image.id)
    setUploadErrors((previous) => ({ ...previous, [image.id]: '' }))
    try {
      const result = await uploadMutation.mutateAsync({ image: image.file, clientOperationId: image.clientOperationId! })
      const cached = { uploadId: result.upload.uploadId, imageUrl: result.upload.imageUrl }
      stagedImages.current.set(image.file, cached)
      setUploaded((previous) => new Set(previous).add(image.id))
      return cached
    } catch (error) {
      setUploadErrors((previous) => ({ ...previous, [image.id]: getErrorMessage(error, { context: 'update' }) }))
      throw error
    } finally { setUploadingId(null) }
  }
  const retryUpload = async (image: ProductImageDraft) => {
    if (!image.file || saveLock.current) return
    saveLock.current = true
    setSaving(true)
    try { await uploadImage({ ...image, file: image.file }); setUploadError(null) }
    catch (error) { setUploadError(getErrorMessage(error, { context: 'update' })) }
    finally { saveLock.current = false; setSaving(false) }
  }
  const submit = async (values: UpdateProductFormValues) => {
    if (!defaults || saveLock.current) return
    if (defaults.expectedUpdatedAt !== currentUpdatedAt) {
      setConflict(true)
      toast.error('Product changed elsewhere. Reload saved values before saving; your draft remains here.')
      return
    }
    saveLock.current = true
    setSaving(true)
    try {
      let payload = buildUpdateProductPayload(values, defaults)
      // The server projects the cover from the ordered gallery, never from a blob preview URL.
      delete payload.imageUrl
      if (galleryDirty) {
        try {
          const gallery = await prepareProductGallery(images, stagedImages.current, uploadImage)
          payload = { ...payload, images: gallery, expectedGalleryRevision: galleryRevision }
        } catch (error) {
          setUploadError(getErrorMessage(error, { context: 'update' }))
          goToSection('images')
          return
        }
      }
      if (!hasProductChanges(payload)) { toast.info('No product changes to save.'); closeEditor(); return }
      const result = await updateMutation.mutateAsync({ id: productId, payload })
      if (result.wordPressSync?.status === 'failed') {
        const retry = result.wordPressSync.auditId
        toast.error(`Product saved; WordPress sync failed. ${result.wordPressSync.message ?? ''}`.trim(), {
          duration: Infinity,
          ...(retry ? { action: { label: 'Retry sync', onClick: async () => {
            try {
              const retried = await retrySyncMutation.mutateAsync(retry)
              if (retried.status === 'failed') throw new Error(retried.message ?? 'WordPress sync failed again.')
              if (retried.status === 'disabled') toast.info('WordPress sync is disabled. The product is saved in the app.')
              else toast.success('WordPress sync completed.')
            } catch (error) { toast.error(getErrorMessage(error, { context: 'update' })) }
          } } } : {}),
        })
      } else if (result.wordPressSync?.status === 'disabled') toast.success('Product saved in the app. WordPress sync is disabled.')
      else toast.success('Product saved.')
      closeEditor()
    } catch (error) {
      if (errorCode(error) === 'PRODUCT_CONFLICT' || errorCode(error) === 'GALLERY_REVISION_CONFLICT') setConflict(true)
      else if (errorCode(error) === 'GALLERY_HYDRATION_REQUIRED') { setUploadError(getErrorMessage(error, { context: 'update' })); goToSection('images') }
      else toast.error(getErrorMessage(error, { context: 'update' }))
    } finally { saveLock.current = false; setSaving(false) }
  }
  const verifyGallery = async () => {
    if (!defaults || saveLock.current) return
    saveLock.current = true
    try {
      const product = await verifyMutation.mutateAsync({ id: productId, expectedUpdatedAt: defaults.expectedUpdatedAt })
      resetGallery(product)
      setValue('expectedUpdatedAt', product.updatedAt)
      setValue('imageUrl', product.imageUrl ?? '')
      setDefaults((previous) => previous ? { ...previous, expectedUpdatedAt: product.updatedAt, imageUrl: product.imageUrl ?? '' } : previous)
      setConflict(false)
    } catch (error) {
      if (errorCode(error) === 'PRODUCT_CONFLICT') setConflict(true)
      setUploadError(getErrorMessage(error, { context: 'load' }))
    } finally { saveLock.current = false }
  }
  const reloadLatest = async () => {
    setReloadError(null)
    const latestProduct = await productQuery.refetch()
    if (latestProduct.isError || !latestProduct.data) {
      setReloadError(getErrorMessage(latestProduct.error, { context: 'load' }))
      throw new Error('Unable to reload the latest product.')
    }
    const fresh = getProductEditDefaults(latestProduct.data, latestProduct.data.salePrice ?? null)
    resettingDraft.current = true
    reset(fresh)
    setDefaults(fresh)
    resetGallery(latestProduct.data)
    clearStoredDraft()
    queueMicrotask(() => { resettingDraft.current = false })
    setConflict(false)
  }

  const renderField = (field: keyof UpdateProductFormValues, label: string, kind: 'text' | 'textarea' | 'money' | 'number' | 'measurement' | 'integer' | 'json' = 'text', hint?: string) => {
    const id = `edit-product-${field}`
    const numeric = ['money', 'number', 'measurement', 'integer'].includes(kind)
    const props = {
      id, disabled, 'aria-invalid': Boolean(errors[field]), 'aria-describedby': errors[field] ? `${id}-error` : undefined,
      ...register(field, numeric ? field === 'regularPrice' ? { valueAsNumber: true } : { setValueAs: parseOptionalNumberInput } : undefined),
    }
    return <FormField key={field} htmlFor={id} label={label} hint={hint} error={errors[field]?.message}>
      {kind === 'textarea' || kind === 'json' ? <textarea {...props} className={`${controlClass} ${kind === 'json' ? 'min-h-48 font-mono text-xs' : 'min-h-24'}`} /> : <Input {...props} type={numeric ? 'number' : 'text'} min={kind === 'integer' ? undefined : numeric ? kind === 'measurement' ? '0.001' : '0' : undefined} step={kind === 'integer' ? '1' : kind === 'money' ? '0.01' : field === 'weightKg' || field === 'lowStockAmount' ? '0.001' : '0.01'} />}
    </FormField>
  }
  const renderCheck = (field: 'backordersAllowed' | 'published' | 'featured' | 'allowReviews', label: string) => <label className="flex min-h-10 items-center gap-3 text-sm text-text-primary"><input type="checkbox" className="size-4 accent-brand-600 focus-visible:outline-2 focus-visible:outline-brand-600" disabled={disabled} {...register(field)} />{label}</label>
  const activeSection = productEditSections.find((entry) => entry.id === section)!
  const invalidSections = new Set(Object.keys(errors).map(getProductEditSection))
  if (uploadError || Object.values(uploadErrors).some(Boolean)) invalidSections.add('images')
  const isLoading = !defaults && (productQuery.isLoading || productQuery.isFetching || categoriesQuery.isLoading)
  const loadError = !defaults ? productQuery.error ?? categoriesQuery.error : null
  const panelClass = 'space-y-5 [&[hidden]]:hidden'

  return <>
    <Dialog open={open} onOpenChange={(nextOpen) => nextOpen ? onOpenChange(true) : requestClose()}>
      <DialogContent className="flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none p-0 md:h-[min(850px,calc(100dvh-3rem))] md:max-h-[calc(100dvh-3rem)] md:w-[calc(100%-3rem)] md:rounded-xl md:max-w-6xl" onOpenAutoFocus={() => { const active = document.activeElement; returnFocusRef.current = active instanceof HTMLElement ? active : null }}>
        <div className="shrink-0 border-b border-border px-5 py-4 pr-12 sm:px-6">
          <DialogHeader><DialogTitle className="text-xl">Edit product</DialogTitle><DialogDescription className="break-words">{productQuery.data ? `${productQuery.data.name} · ${productQuery.data.sku}` : 'Loading product details…'}</DialogDescription></DialogHeader>
        </div>
        {isLoading ? <p className="p-6 text-sm text-text-secondary" role="status">Loading product details…</p> : loadError ? <div className="space-y-3 p-6"><p role="alert" className="text-sm text-error">{getErrorMessage(loadError, { context: 'load' })}</p><Button variant="secondary" onClick={() => { void productQuery.refetch(); void categoriesQuery.refetch() }}>Retry loading</Button></div> : defaults && productQuery.data && categoriesQuery.data ? (
          <form className="flex min-h-0 flex-1 flex-col" onSubmit={handleSubmit(submit, onInvalid)} noValidate aria-busy={isSaving}>
            <div className="flex min-h-0 flex-1 flex-col md:flex-row">
              <aside className="shrink-0 border-b border-border bg-background px-4 py-3 md:flex md:w-56 md:flex-col md:border-b-0 md:border-r md:p-3">
                <div className="flex items-center gap-3 md:hidden"><label htmlFor="edit-product-section" className="text-sm font-medium">Section</label><select id="edit-product-section" className={controlClass} value={section} onChange={(event) => goToSection(event.target.value as ProductEditSection)}>{productEditSections.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}{invalidSections.has(entry.id) ? ' · needs attention' : ''}</option>)}</select></div>
                <nav className="hidden space-y-1 md:block" aria-label="Product editor sections">
                  {productEditSections.map((entry, index) => { const Icon = sectionIcons[index]; const invalid = invalidSections.has(entry.id); return <button key={entry.id} type="button" aria-controls={`edit-panel-${entry.id}`} aria-current={section === entry.id ? 'true' : undefined} onClick={() => goToSection(entry.id)} className={`flex min-h-11 w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-brand-600 ${invalid ? 'border-error/40 text-error' : section === entry.id ? 'border-brand-600/20 bg-brand-50 font-medium text-brand-700' : 'border-transparent text-text-secondary hover:bg-surface'}`}><Icon className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" /><span className="min-w-0 flex-1">{entry.label}{invalid ? <span className="block text-xs">Needs attention</span> : null}</span>{entry.id === 'images' ? <span className="text-xs tabular-nums">{images.length}</span> : null}</button> })}
                </nav>
                <div className="mt-auto hidden space-y-2 border-t border-border px-3 pt-4 text-xs text-text-secondary md:block"><p className="font-medium text-text-primary">Separate workflows</p><p>Stock quantities and costing are managed outside this editor.</p></div>
              </aside>
              <div ref={contentRef} className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6">
                <header className="mb-5"><h3 id={`edit-${section}-heading`} tabIndex={-1} className="text-lg font-semibold text-text-primary focus-visible:outline-2 focus-visible:outline-brand-600">{activeSection.label}</h3><p className="mt-1 text-sm text-text-secondary">{activeSection.description}</p></header>
                {conflict ? <div className="mb-5 rounded-lg border border-warning/50 bg-pending-bg p-3 text-sm text-pending-text" role="alert"><p>This product changed after you opened the editor. Your draft is retained. Reload only if you want to discard your changes.</p><Button className="mt-3" type="button" variant="secondary" size="sm" disabled={disabled} onClick={() => setReloadConfirmOpen(true)}>Reload latest</Button></div> : null}
                {reloadError ? <p className="mb-4 text-sm text-error" role="alert">{reloadError}</p> : null}
                {Object.keys(errors).length ? <p className="mb-5 rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error" role="alert">Review {Object.keys(errors).length} {Object.keys(errors).length === 1 ? 'field' : 'fields'} before saving. Your edits have been kept.</p> : null}
                <section id="edit-panel-general" hidden={section !== 'general'} className={panelClass} aria-label="General">
                  <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-4 sm:grid-cols-[minmax(0,1fr)_9rem] sm:gap-5">
                    <div className="grid content-start gap-4 sm:grid-cols-2"><div className="sm:col-span-2">{renderField('name', 'Product name')}</div>{renderField('sku', 'SKU')}
                      <FormField htmlFor="edit-product-categoryId" label="Category" hint="Choose Uncategorized to clear the category." error={errors.categoryId?.message}><select id="edit-product-categoryId" className={controlClass} disabled={disabled} aria-invalid={Boolean(errors.categoryId)} aria-describedby={errors.categoryId ? 'edit-product-categoryId-error' : undefined} {...register('categoryId')}><option value="">Uncategorized</option>{categoriesQuery.data.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></FormField>
                      <div className="sm:col-span-2">{renderField('slug', 'Slug')}</div>
                    </div>
                    <div className="flex flex-col gap-2 rounded-lg border border-border bg-background p-2 text-center"><ProductDraftPreview url={images[0]?.url} alt="Current cover image" className="aspect-square w-full" /><p className="text-xs text-text-secondary">{images.length} {images.length === 1 ? 'image' : 'images'}</p><Button type="button" variant="link" size="sm" className="h-auto whitespace-normal px-1 py-2" onClick={() => goToSection('images')}>Manage images</Button></div>
                  </div>
                  <div className="space-y-4 border-t border-border pt-5">{renderField('shortDescription', 'Short description', 'textarea')}{renderField('description', 'Description', 'textarea')}</div>
                </section>
                <section id="edit-panel-images" hidden={section !== 'images'} className={panelClass} aria-label="Images"><ProductEditImages images={images} disabled={disabled} galleryReady={galleryReady} error={uploadError ?? errors.imageUrl?.message ?? null} uploadErrors={uploadErrors} uploaded={uploaded} uploadingId={uploadingId} onChange={changeImages} onAddFiles={addFiles} onRetry={(image) => void retryUpload(image)} onVerify={() => void verifyGallery()} /></section>
                <section id="edit-panel-specifications" hidden={section !== 'specifications'} className={panelClass} aria-label="Specifications">
                  <div className="grid gap-4 sm:grid-cols-2">{renderField('latinName', 'Latin name')}{renderField('unitOfMeasure', 'Unit of measure')}{renderField('potSize', 'Pot size')}{renderField('height', 'Display height')}{renderField('shape', 'Shape')}{renderField('origin', 'Origin')}{renderField('colorType', 'Color type')}{renderField('potType', 'Pot type')}</div>
                  <div className="border-t border-border pt-5"><h4 className="mb-4 text-sm font-semibold">Dimensions</h4><div className="grid gap-4 sm:grid-cols-2">{renderField('weightKg', 'Weight (kg)', 'measurement', 'Leave blank to clear; positive values only.')}{renderField('lengthCm', 'Length (cm)', 'measurement', 'Leave blank to clear; positive values only.')}{renderField('widthCm', 'Width (cm)', 'measurement', 'Leave blank to clear; positive values only.')}{renderField('heightCm', 'Height (cm)', 'measurement', 'Leave blank to clear; positive values only.')}</div></div>
                </section>
                <section id="edit-panel-pricing" hidden={section !== 'pricing'} className={panelClass} aria-label="Pricing and inventory">
                  {canEditPricing ? (
                    <div className="grid gap-4 sm:grid-cols-2">{renderField('regularPrice', 'Regular price (QAR)', 'money')}{renderField('salePrice', 'Sale price (QAR)', 'money', 'Leave blank to clear the sale price.')}</div>
                  ) : (
                    <div className="rounded-lg border border-border bg-background p-4">
                      <h4 className="text-sm font-semibold">Prices</h4>
                      <p className="mt-1 text-xs text-text-secondary">Prices are managed by administrators and cannot be edited here.</p>
                      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                        <div><dt className="text-xs text-text-secondary">Regular price</dt><dd className="mt-0.5 font-medium tabular-nums">{formatPrice(productQuery.data.regularPrice)}</dd></div>
                        <div><dt className="text-xs text-text-secondary">Sale price</dt><dd className="mt-0.5 font-medium tabular-nums">{formatPrice(productQuery.data.salePrice)}</dd></div>
                      </dl>
                    </div>
                  )}
                  <div className="border-t border-border pt-5"><h4 className="mb-4 text-sm font-semibold">Stock snapshot</h4><dl className="grid grid-cols-3 gap-3 rounded-lg border border-border bg-background p-4 text-sm">{([['Total', productQuery.data.totalQuantity], ['Reserved', productQuery.data.reservedQuantity], ['Available', productQuery.data.availableQuantity]] as const).map(([label, value]) => <div key={label}><dt className="text-xs text-text-secondary">{label}</dt><dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd></div>)}</dl><p className="mt-3 text-xs text-text-secondary">{canEditPricing ? 'Use the separate Adjust stock workflow to change quantities. Costing is also managed separately.' : 'Stock quantities and costing can only be changed by authorized administrators.'}</p></div>
                  <div className="grid gap-4 sm:grid-cols-2">{renderField('lowStockAmount', 'Low-stock threshold', 'number', 'Leave blank to use the default threshold.')}{renderCheck('backordersAllowed', 'Allow backorders')}</div>
                </section>
                <section id="edit-panel-catalog" hidden={section !== 'catalog'} className={panelClass} aria-label="Catalog and publishing">
                  <div className="grid gap-4 sm:grid-cols-2"><FormField htmlFor="edit-product-catalogVisibility" label="Catalog visibility" error={errors.catalogVisibility?.message}><select id="edit-product-catalogVisibility" className={controlClass} disabled={disabled} {...register('catalogVisibility')}><option value="__default__">Use default</option><option value="visible">Visible</option><option value="hidden">Hidden</option></select></FormField>{renderField('position', 'Display position', 'integer')}{renderField('tags', 'Tags')}{renderField('brand', 'Brand')}</div>
                  <div className="grid gap-x-4 sm:grid-cols-2">{renderCheck('published', 'Published')}{renderCheck('featured', 'Featured')}{renderCheck('allowReviews', 'Allow reviews')}</div>
                  <div className="grid gap-4 border-t border-border pt-5 sm:grid-cols-2">{renderField('purchaseNote', 'Purchase note', 'textarea')}{renderField('shippingClass', 'Shipping class')}</div>
                </section>
                <section id="edit-panel-advanced" hidden={section !== 'advanced'} className={panelClass} aria-label="Advanced">
                  <p className="rounded-lg border border-border bg-background p-3 text-sm text-text-secondary">Existing unknown keys are preserved unless you edit this JSON. Leave blank to clear the object.</p>
                  <div className="space-y-4">{renderField('attributesJson', 'Attributes (JSON object)', 'json')}{renderField('metaJson', 'Meta (JSON object)', 'json')}</div>
                  <dl className="space-y-2 border-t border-border pt-4 text-xs text-text-secondary"><div><dt className="font-medium">Product ID</dt><dd className="break-all">{productQuery.data.id}</dd></div><div><dt className="font-medium">WooCommerce ID</dt><dd>{productQuery.data.woocommerceId ?? 'Not linked'}</dd></div></dl><p className="text-xs text-text-secondary">Identifiers, timestamps, sync time and activation status are managed separately.</p>
                </section>
              </div>
            </div>
            <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-surface-raised px-5 py-4 sm:px-6">
              <div className="text-xs text-text-secondary"><p role="status" className="flex items-center gap-2"><span aria-hidden="true" className={`size-2 rounded-full ${dirty ? 'bg-warning' : 'bg-text-muted'}`} />{dirty ? 'Unsaved changes' : 'No unsaved changes'}</p><p className="mt-1">{activeSection.label} · {productEditSections.findIndex((entry) => entry.id === section) + 1} of {productEditSections.length}</p></div>
              <DialogFormActions isSubmitting={isSaving} submitLabel="Save changes" submittingLabel={uploadMutation.isPending ? 'Uploading images…' : verifyMutation.isPending ? 'Verifying…' : 'Saving…'} onCancel={requestClose} />
            </footer>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
    <ConfirmDialog open={discardOpen} onOpenChange={setDiscardOpen} onCloseAutoFocus={(event) => { event.preventDefault(); if (contentRef.current?.isConnected) document.getElementById(`edit-${section}-heading`)?.focus(); else returnFocusRef.current?.focus() }} title="Discard product changes?" description="Your unsaved product changes and selected images will be discarded." variant="warning" confirmLabel="Discard changes" onConfirm={closeEditor} />
    <ConfirmDialog open={reloadConfirmOpen} onOpenChange={setReloadConfirmOpen} onCloseAutoFocus={(event) => { event.preventDefault(); document.getElementById(`edit-${section}-heading`)?.focus() }} title="Reload latest product?" description="This replaces your current draft with the latest saved product details. Selected images will also be cleared." variant="warning" confirmLabel="Reload latest" onConfirm={reloadLatest} />
  </>
}
