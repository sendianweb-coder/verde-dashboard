import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, type SubmitErrorHandler } from 'react-hook-form'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { DialogFormActions } from '@/components/shared/DialogFormActions'
import { FormField } from '@/components/shared/FormField'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useCategories } from '@/hooks/useCategories'
import { useProduct, useProductEditFields, useRetryProductWordPressSync, useUpdateProduct } from '@/hooks/useProducts'
import { useUploadStagedInventoryImage } from '@/hooks/useInventoryWorkbook'
import { getErrorMessage } from '@/lib/errors'
import { buildUpdateProductPayload, getOrUploadProductImageUrl, getProductEditDefaults, hasProductChanges, parseOptionalNumberInput, validateProductImage } from '@/lib/productEdit'
import { updateProductSchema, type UpdateProductFormValues } from '@/lib/validators'

interface EditProductDialogProps {
  open: boolean
  productId: string
  onOpenChange: (open: boolean) => void
}

export function EditProductDialog({ open, productId, onOpenChange }: EditProductDialogProps) {
  const productQuery = useProduct(productId)
  const editFieldsQuery = useProductEditFields(productId, open)
  const categoriesQuery = useCategories()
  const updateMutation = useUpdateProduct()
  const uploadMutation = useUploadStagedInventoryImage()
  const retrySyncMutation = useRetryProductWordPressSync()
  const [defaults, setDefaults] = useState<UpdateProductFormValues | null>(null)
  const [selectedImage, setSelectedImage] = useState<File | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [reloadConfirmOpen, setReloadConfirmOpen] = useState(false)
  const [reloadError, setReloadError] = useState<string | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const initialized = useRef(false)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const advancedRef = useRef<HTMLDetailsElement>(null)
  const stagedImage = useRef<{ file: File; imageUrl: string } | null>(null)

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    setFocus,
    watch,
    formState: { errors, isDirty },
  } = useForm<UpdateProductFormValues>({
    resolver: zodResolver(updateProductSchema),
    mode: 'onSubmit',
  })

  useEffect(() => {
    if (!selectedImage) {
      setImagePreview(null)
      return
    }
    const previewUrl = URL.createObjectURL(selectedImage)
    setImagePreview(previewUrl)
    return () => URL.revokeObjectURL(previewUrl)
  }, [selectedImage])

  useEffect(() => {
    if (!open) {
      initialized.current = false
      setDefaults(null)
      setSelectedImage(null)
      setUploadError(null)
      setConflict(false)
      setDiscardOpen(false)
      setReloadConfirmOpen(false)
      setReloadError(null)
      stagedImage.current = null
      reset()
      return
    }
    if (initialized.current || productQuery.isFetching || editFieldsQuery.isFetching || categoriesQuery.isLoading || !productQuery.data || !editFieldsQuery.data || !categoriesQuery.data) return
    const initialValues = getProductEditDefaults(productQuery.data, editFieldsQuery.data.salePrice)
    reset(initialValues)
    setDefaults(initialValues)
    initialized.current = true
  }, [open, productQuery.data, productQuery.isFetching, editFieldsQuery.data, editFieldsQuery.isFetching, categoriesQuery.data, categoriesQuery.isLoading, reset])

  const currentUpdatedAt = productQuery.data?.updatedAt
  useEffect(() => {
    if (defaults && currentUpdatedAt && currentUpdatedAt !== defaults.expectedUpdatedAt) setConflict(true)
  }, [currentUpdatedAt, defaults])

  const closeEditor = () => {
    const returnFocus = returnFocusRef.current
    onOpenChange(false)
    window.requestAnimationFrame(() => {
      if (returnFocus?.isConnected) returnFocus.focus()
    })
  }

  const requestClose = () => {
    if (isDirty || selectedImage) {
      setDiscardOpen(true)
    } else {
      closeEditor()
    }
  }

  const onInvalid: SubmitErrorHandler<UpdateProductFormValues> = (formErrors) => {
    const firstField = Object.keys(formErrors)[0] as keyof UpdateProductFormValues | undefined
    if (!firstField) return
    if (firstField === 'attributesJson' || firstField === 'metaJson') {
      if (advancedRef.current) advancedRef.current.open = true
      window.setTimeout(() => setFocus(firstField), 0)
    } else {
      setFocus(firstField)
    }
  }

  const handleImageSelection = (event: ChangeEvent<HTMLInputElement>) => {
    const image = event.target.files?.[0] ?? null
    setUploadError(null)
    if (!image) {
      setSelectedImage(null)
      stagedImage.current = null
      return
    }
    const validationError = validateProductImage(image)
    if (validationError) {
      setUploadError(validationError)
      event.target.value = ''
      return
    }
    stagedImage.current = null
    setSelectedImage(image)
  }

  const clearSelectedImage = () => {
    setSelectedImage(null)
    stagedImage.current = null
    if (imageInputRef.current) imageInputRef.current.value = ''
  }

  const submit = async (values: UpdateProductFormValues) => {
    if (!defaults) return
    let payload = buildUpdateProductPayload(values, defaults)
    if (selectedImage) {
      try {
        const imageUrl = await getOrUploadProductImageUrl(
          selectedImage,
          stagedImage.current,
          (image) => uploadMutation.mutateAsync({ image }),
        )
        stagedImage.current = { file: selectedImage, imageUrl }
        payload = { ...payload, imageUrl }
      } catch (error) {
        setUploadError(getErrorMessage(error, { context: 'update' }))
        return
      }
    }
    if (!hasProductChanges(payload)) {
      toast.info('No product changes to save.')
      closeEditor()
      return
    }
    try {
      const result = await updateMutation.mutateAsync({ id: productId, payload })
      if (result.wordPressSync?.status === 'failed') {
        const retry = result.wordPressSync.auditId
        toast.error(`Product saved; WordPress sync failed. ${result.wordPressSync.message ?? ''}`.trim(), {
          ...(retry ? {
            action: {
              label: 'Retry sync',
              onClick: async () => {
                try {
                  const retryResult = await retrySyncMutation.mutateAsync(retry)
                  if (retryResult.status === 'failed') throw new Error(retryResult.message ?? 'WordPress sync failed again.')
                  toast.success('WordPress sync completed.')
                } catch (error) {
                  toast.error(getErrorMessage(error, { context: 'update' }))
                }
              },
            },
          } : {}),
        })
      } else {
        toast.success('Product saved.')
      }
      closeEditor()
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'response' in error
        ? (error as { response?: { data?: { code?: string } } }).response?.data?.code
        : undefined
      if (code === 'PRODUCT_CONFLICT') {
        setConflict(true)
      } else {
        toast.error(getErrorMessage(error, { context: 'update' }))
      }
    }
  }

  const reloadLatest = async () => {
    setReloadError(null)
    const [latestProduct, latestFields] = await Promise.all([productQuery.refetch(), editFieldsQuery.refetch()])
    if (latestProduct.isError || latestFields.isError || !latestProduct.data || !latestFields.data) {
      setReloadError(getErrorMessage(latestProduct.error ?? latestFields.error, { context: 'load' }))
      throw new Error('Unable to reload the latest product.')
    }
    const freshValues = getProductEditDefaults(latestProduct.data, latestFields.data.salePrice)
    reset(freshValues)
    setDefaults(freshValues)
    setConflict(false)
    clearSelectedImage()
    setUploadError(null)
  }

  const isLoading = !defaults && (productQuery.isLoading || productQuery.isFetching || editFieldsQuery.isLoading || editFieldsQuery.isFetching || categoriesQuery.isLoading)
  const loadError = !defaults ? productQuery.error ?? editFieldsQuery.error ?? categoriesQuery.error : null
  const isSaving = updateMutation.isPending || uploadMutation.isPending
  const disabled = isSaving || !defaults
  const imageUrlRegistration = register('imageUrl')
  const watchedImageUrl = watch('imageUrl')
  const previewSource = imagePreview || watchedImageUrl

  return (
    <>
      <Dialog open={open} onOpenChange={(nextOpen) => nextOpen ? onOpenChange(true) : requestClose()}>
        <DialogContent
          className="flex max-h-[92dvh] w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden p-0 sm:w-full sm:max-w-4xl"
          onOpenAutoFocus={() => {
            const activeElement = document.activeElement
            returnFocusRef.current = activeElement instanceof HTMLElement ? activeElement : null
          }}
        >
          <div className="border-b border-border p-5 sm:p-6">
            <DialogHeader>
              <DialogTitle>Edit product</DialogTitle>
              <DialogDescription>
                Save catalog changes separately from stock and costing. Total, reserved, and available quantities are not edited here.
              </DialogDescription>
            </DialogHeader>
          </div>

          {isLoading ? (
            <p className="p-6 text-sm text-text-secondary" role="status">Loading product details...</p>
          ) : loadError ? (
            <p className="m-6 rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error" role="alert">
              {getErrorMessage(loadError, { context: 'load' })}
            </p>
          ) : productQuery.data && categoriesQuery.data ? (
            <form className="min-h-0 overflow-y-auto" onSubmit={handleSubmit(submit, onInvalid)} noValidate>
              <div className="space-y-6 p-5 sm:p-6">
                <section aria-labelledby="edit-identity-heading" className="space-y-3">
                  <h3 id="edit-identity-heading" className="text-sm font-semibold text-text-primary">Identity</h3>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField htmlFor="edit-product-name" label="Product name" error={errors.name?.message}>
                      <Input id="edit-product-name" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? 'edit-product-name-error' : undefined} disabled={disabled} {...register('name')} />
                    </FormField>
                    <FormField htmlFor="edit-product-sku" label="SKU" error={errors.sku?.message}>
                      <Input id="edit-product-sku" aria-invalid={Boolean(errors.sku)} aria-describedby={errors.sku ? 'edit-product-sku-error' : undefined} disabled={disabled} {...register('sku')} />
                    </FormField>
                    <FormField htmlFor="edit-product-category" label="Category" hint="Choose Uncategorized to clear the category." error={errors.categoryId?.message}>
                      <select id="edit-product-category" aria-invalid={Boolean(errors.categoryId)} aria-describedby={errors.categoryId ? 'edit-product-category-error' : undefined} className="flex h-9 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-text-primary focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-50" disabled={disabled} {...register('categoryId')}>
                        <option value="">Uncategorized</option>
                        {categoriesQuery.data.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                      </select>
                    </FormField>
                    <FormField htmlFor="edit-product-slug" label="Slug" error={errors.slug?.message}>
                      <Input id="edit-product-slug" aria-invalid={Boolean(errors.slug)} aria-describedby={errors.slug ? 'edit-product-slug-error' : undefined} disabled={disabled} {...register('slug')} />
                    </FormField>
                  </div>
                </section>

                <section aria-labelledby="edit-description-heading" className="space-y-3">
                  <h3 id="edit-description-heading" className="text-sm font-semibold text-text-primary">Descriptions and specifications</h3>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField htmlFor="edit-product-description" label="Description" error={errors.description?.message}>
                      <textarea id="edit-product-description" aria-invalid={Boolean(errors.description)} aria-describedby={errors.description ? 'edit-product-description-error' : undefined} className="min-h-24 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-text-primary focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-50" disabled={disabled} {...register('description')} />
                    </FormField>
                    <FormField htmlFor="edit-product-short-description" label="Short description" error={errors.shortDescription?.message}>
                      <textarea id="edit-product-short-description" aria-invalid={Boolean(errors.shortDescription)} aria-describedby={errors.shortDescription ? 'edit-product-short-description-error' : undefined} className="min-h-24 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-text-primary focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-50" disabled={disabled} {...register('shortDescription')} />
                    </FormField>
                    <FormField htmlFor="edit-product-latin-name" label="Latin name" error={errors.latinName?.message}>
                      <Input id="edit-product-latin-name" aria-invalid={Boolean(errors.latinName)} aria-describedby={errors.latinName ? 'edit-product-latin-name-error' : undefined} disabled={disabled} {...register('latinName')} />
                    </FormField>
                    <FormField htmlFor="edit-product-pot-size" label="Pot size" error={errors.potSize?.message}>
                      <Input id="edit-product-pot-size" aria-invalid={Boolean(errors.potSize)} aria-describedby={errors.potSize ? 'edit-product-pot-size-error' : undefined} disabled={disabled} {...register('potSize')} />
                    </FormField>
                    <FormField htmlFor="edit-product-display-height" label="Display height" error={errors.height?.message}>
                      <Input id="edit-product-display-height" aria-invalid={Boolean(errors.height)} aria-describedby={errors.height ? 'edit-product-display-height-error' : undefined} disabled={disabled} {...register('height')} />
                    </FormField>
                    <FormField htmlFor="edit-product-unit" label="Unit of measure" error={errors.unitOfMeasure?.message}>
                      <Input id="edit-product-unit" aria-invalid={Boolean(errors.unitOfMeasure)} aria-describedby={errors.unitOfMeasure ? 'edit-product-unit-error' : undefined} disabled={disabled} {...register('unitOfMeasure')} />
                    </FormField>
                    <FormField htmlFor="edit-product-shape" label="Shape" error={errors.shape?.message}>
                      <Input id="edit-product-shape" aria-invalid={Boolean(errors.shape)} aria-describedby={errors.shape ? 'edit-product-shape-error' : undefined} disabled={disabled} {...register('shape')} />
                    </FormField>
                    <FormField htmlFor="edit-product-origin" label="Origin" error={errors.origin?.message}>
                      <Input id="edit-product-origin" aria-invalid={Boolean(errors.origin)} aria-describedby={errors.origin ? 'edit-product-origin-error' : undefined} disabled={disabled} {...register('origin')} />
                    </FormField>
                    <FormField htmlFor="edit-product-color-type" label="Color type" error={errors.colorType?.message}>
                      <Input id="edit-product-color-type" aria-invalid={Boolean(errors.colorType)} aria-describedby={errors.colorType ? 'edit-product-color-type-error' : undefined} disabled={disabled} {...register('colorType')} />
                    </FormField>
                    <FormField htmlFor="edit-product-pot-type" label="Pot type" error={errors.potType?.message}>
                      <Input id="edit-product-pot-type" aria-invalid={Boolean(errors.potType)} aria-describedby={errors.potType ? 'edit-product-pot-type-error' : undefined} disabled={disabled} {...register('potType')} />
                    </FormField>
                  </div>
                </section>

                <section aria-labelledby="edit-image-heading" className="space-y-3">
                  <h3 id="edit-image-heading" className="text-sm font-semibold text-text-primary">Primary image</h3>
                  <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
                    <div className="space-y-3">
                      <FormField htmlFor="edit-product-image-url" label="Image URL" hint="Paste an HTTP or HTTPS URL, or select a file below." error={errors.imageUrl?.message}>
                        <Input
                          id="edit-product-image-url"
                          type="url"
                          aria-invalid={Boolean(errors.imageUrl)}
                          aria-describedby={errors.imageUrl ? 'edit-product-image-url-error' : undefined}
                          disabled={disabled}
                          {...imageUrlRegistration}
                          onChange={(event) => {
                            imageUrlRegistration.onChange(event)
                            if (selectedImage) clearSelectedImage()
                          }}
                        />
                      </FormField>
                      <FormField htmlFor="edit-product-image-file" label="Image file" hint="JPEG, PNG, or WebP up to 5 MB. Uploads only when you save.">
                        <Input ref={imageInputRef} id="edit-product-image-file" type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" disabled={disabled} onChange={handleImageSelection} />
                      </FormField>
                      {uploadError ? <p className="text-sm text-error" role="alert">{uploadError}</p> : null}
                      <Button type="button" variant="secondary" size="sm" disabled={disabled || (!selectedImage && !watchedImageUrl && !imagePreview)} onClick={() => {
                        clearSelectedImage()
                        setValue('imageUrl', '', { shouldDirty: true, shouldValidate: true })
                      }}>Remove image</Button>
                    </div>
                    <div className="flex min-h-36 items-center justify-center rounded-lg border border-border bg-background p-2">
                      {previewSource ? (
                        <img src={previewSource} alt={`${productQuery.data.name} preview`} className="max-h-48 w-full object-contain" />
                      ) : <p className="text-sm text-text-muted">No image</p>}
                    </div>
                  </div>
                </section>

                <section aria-labelledby="edit-pricing-heading" className="space-y-3">
                  <h3 id="edit-pricing-heading" className="text-sm font-semibold text-text-primary">Pricing</h3>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField htmlFor="edit-product-regular-price" label="Regular price" error={errors.regularPrice?.message}>
                      <Input id="edit-product-regular-price" type="number" min="0" step="0.01" aria-invalid={Boolean(errors.regularPrice)} aria-describedby={errors.regularPrice ? 'edit-product-regular-price-error' : undefined} disabled={disabled} {...register('regularPrice', { valueAsNumber: true })} />
                    </FormField>
                    <FormField htmlFor="edit-product-sale-price" label="Sale price" hint="Leave blank to clear the sale price." error={errors.salePrice?.message}>
                      <Input id="edit-product-sale-price" type="number" min="0" step="0.01" aria-invalid={Boolean(errors.salePrice)} aria-describedby={errors.salePrice ? 'edit-product-sale-price-error' : undefined} disabled={disabled} {...register('salePrice', { setValueAs: parseOptionalNumberInput })} />
                    </FormField>
                  </div>
                </section>

                <section aria-labelledby="edit-inventory-heading" className="space-y-3">
                  <h3 id="edit-inventory-heading" className="text-sm font-semibold text-text-primary">Inventory policy</h3>
                  <p className="text-sm text-text-secondary">
                    Total stock: {productQuery.data.totalQuantity}; reserved: {productQuery.data.reservedQuantity}; available: {productQuery.data.availableQuantity}. Use Adjust stock to change quantity; stock status is managed from inventory policy.
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField htmlFor="edit-product-low-stock" label="Low-stock threshold" hint="Leave blank to use the default threshold." error={errors.lowStockAmount?.message}>
                      <Input id="edit-product-low-stock" type="number" min="0" step="0.001" aria-invalid={Boolean(errors.lowStockAmount)} aria-describedby={errors.lowStockAmount ? 'edit-product-low-stock-error' : undefined} disabled={disabled} {...register('lowStockAmount', { setValueAs: parseOptionalNumberInput })} />
                    </FormField>
                    <label className="flex min-h-9 items-center gap-2 text-sm text-text-primary">
                      <input type="checkbox" className="h-4 w-4 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600" disabled={disabled} {...register('backordersAllowed')} />
                      Allow backorders
                    </label>
                  </div>
                </section>

                <section aria-labelledby="edit-catalog-heading" className="space-y-3">
                  <h3 id="edit-catalog-heading" className="text-sm font-semibold text-text-primary">Catalog and publishing</h3>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField htmlFor="edit-product-catalog-visibility" label="Catalog visibility" error={errors.catalogVisibility?.message}>
                      <select id="edit-product-catalog-visibility" aria-invalid={Boolean(errors.catalogVisibility)} aria-describedby={errors.catalogVisibility ? 'edit-product-catalog-visibility-error' : undefined} className="flex h-9 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-text-primary focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-50" disabled={disabled} {...register('catalogVisibility')}>
                        <option value="__default__">Use default</option>
                        <option value="visible">Visible</option>
                        <option value="hidden">Hidden</option>
                      </select>
                    </FormField>
                    <FormField htmlFor="edit-product-tags" label="Tags" error={errors.tags?.message}>
                      <Input id="edit-product-tags" aria-invalid={Boolean(errors.tags)} aria-describedby={errors.tags ? 'edit-product-tags-error' : undefined} disabled={disabled} {...register('tags')} />
                    </FormField>
                    <FormField htmlFor="edit-product-brand" label="Brand" error={errors.brand?.message}>
                      <Input id="edit-product-brand" aria-invalid={Boolean(errors.brand)} aria-describedby={errors.brand ? 'edit-product-brand-error' : undefined} disabled={disabled} {...register('brand')} />
                    </FormField>
                    <FormField htmlFor="edit-product-position" label="Display position" error={errors.position?.message}>
                      <Input id="edit-product-position" type="number" step="1" aria-invalid={Boolean(errors.position)} aria-describedby={errors.position ? 'edit-product-position-error' : undefined} disabled={disabled} {...register('position', { setValueAs: parseOptionalNumberInput })} />
                    </FormField>
                    <label className="flex min-h-9 items-center gap-2 text-sm text-text-primary">
                      <input type="checkbox" className="h-4 w-4 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600" disabled={disabled} {...register('published')} />
                      Published
                    </label>
                    <label className="flex min-h-9 items-center gap-2 text-sm text-text-primary">
                      <input type="checkbox" className="h-4 w-4 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600" disabled={disabled} {...register('featured')} />
                      Featured
                    </label>
                    <label className="flex min-h-9 items-center gap-2 text-sm text-text-primary">
                      <input type="checkbox" className="h-4 w-4 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600" disabled={disabled} {...register('allowReviews')} />
                      Allow reviews
                    </label>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField htmlFor="edit-product-purchase-note" label="Purchase note" error={errors.purchaseNote?.message}>
                      <textarea id="edit-product-purchase-note" aria-invalid={Boolean(errors.purchaseNote)} aria-describedby={errors.purchaseNote ? 'edit-product-purchase-note-error' : undefined} className="min-h-20 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-text-primary focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-50" disabled={disabled} {...register('purchaseNote')} />
                    </FormField>
                    <FormField htmlFor="edit-product-shipping-class" label="Shipping class" error={errors.shippingClass?.message}>
                      <Input id="edit-product-shipping-class" aria-invalid={Boolean(errors.shippingClass)} aria-describedby={errors.shippingClass ? 'edit-product-shipping-class-error' : undefined} disabled={disabled} {...register('shippingClass')} />
                    </FormField>
                  </div>
                </section>

                <section aria-labelledby="edit-dimensions-heading" className="space-y-3">
                  <h3 id="edit-dimensions-heading" className="text-sm font-semibold text-text-primary">Dimensions</h3>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {(['weightKg', 'lengthCm', 'widthCm', 'heightCm'] as const).map((field) => {
                      const label = field === 'weightKg' ? 'Weight (kg)' : `${field.replace('Cm', '')} (cm)`
                      const id = `edit-product-${field}`
                      return (
                        <FormField key={field} htmlFor={id} label={label} hint="Leave blank to clear; values must be positive." error={errors[field]?.message}>
                          <Input id={id} type="number" min="0.001" step={field === 'weightKg' ? '0.001' : '0.01'} aria-invalid={Boolean(errors[field])} aria-describedby={errors[field] ? `${id}-error` : undefined} disabled={disabled} {...register(field, { setValueAs: parseOptionalNumberInput })} />
                        </FormField>
                      )
                    })}
                  </div>
                </section>

                <details ref={advancedRef} className="rounded-lg border border-border p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-text-primary">Advanced metadata (JSON objects)</summary>
                  <p className="my-3 text-sm text-text-secondary">Existing unknown keys are preserved unless you edit this JSON. Leave blank to clear the object.</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField htmlFor="edit-product-attributes" label="Attributes" error={errors.attributesJson?.message}>
                      <textarea id="edit-product-attributes" aria-invalid={Boolean(errors.attributesJson)} aria-describedby={errors.attributesJson ? 'edit-product-attributes-error' : undefined} className="min-h-40 w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs text-text-primary focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-50" disabled={disabled} {...register('attributesJson')} />
                    </FormField>
                    <FormField htmlFor="edit-product-meta" label="Meta" error={errors.metaJson?.message}>
                      <textarea id="edit-product-meta" aria-invalid={Boolean(errors.metaJson)} aria-describedby={errors.metaJson ? 'edit-product-meta-error' : undefined} className="min-h-40 w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs text-text-primary focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-50" disabled={disabled} {...register('metaJson')} />
                    </FormField>
                  </div>
                </details>

                <p className="text-xs text-text-secondary">Product ID, WooCommerce ID, created/updated timestamps, sync time, and activation status are managed separately.</p>
                {conflict ? (
                  <div className="rounded-lg border border-warning/50 bg-pending-bg p-3 text-sm text-pending-text" role="alert">
                    This product changed after you opened the editor. Your draft is retained. Reload the latest version only if you want to discard your changes.
                    <div className="mt-3">
                      <Button type="button" variant="secondary" size="sm" onClick={() => setReloadConfirmOpen(true)}>Reload latest</Button>
                    </div>
                  </div>
                ) : null}
                {reloadError ? <p className="text-sm text-error" role="alert">{reloadError}</p> : null}
              </div>
              <div className="sticky bottom-0 border-t border-border bg-surface-raised p-4">
                <DialogFormActions isSubmitting={isSaving} submitLabel="Save changes" submittingLabel={uploadMutation.isPending ? 'Uploading image...' : 'Saving...'} onCancel={requestClose} />
              </div>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title="Discard product changes?"
        description="Your unsaved product changes and selected image will be discarded."
        variant="warning"
        confirmLabel="Discard changes"
        onConfirm={closeEditor}
      />
      <ConfirmDialog
        open={reloadConfirmOpen}
        onOpenChange={setReloadConfirmOpen}
        title="Reload latest product?"
        description="This replaces your current draft with the latest saved product details. Your selected image will also be cleared."
        variant="warning"
        confirmLabel="Reload latest"
        onConfirm={reloadLatest}
      />
    </>
  )
}
