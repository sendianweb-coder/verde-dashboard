import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { toast } from 'sonner'

import { FormField } from '@/components/shared/FormField'
import { DialogFormActions } from '@/components/shared/DialogFormActions'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useCategories } from '@/hooks/useCategories'
import { useUploadStagedInventoryImage } from '@/hooks/useInventoryWorkbook'
import { useCreateProduct } from '@/hooks/useProducts'
import { getErrorMessage } from '@/lib/errors'
import { parseOptionalNumberInput, validateProductImage } from '@/lib/productEdit'
import { createProductSchema, type CreateProductFormValues } from '@/lib/validators'

interface CreateProductDialogProps {
  onCreate?: () => void
  children: React.ReactNode
}

export function CreateProductDialog({ onCreate, children }: CreateProductDialogProps) {
  const [open, setOpen] = useState(false)
  const categoriesQuery = useCategories()
  const createProductMutation = useCreateProduct()
  const uploadImageMutation = useUploadStagedInventoryImage()
  const [selectedImage, setSelectedImage] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [imageUploadError, setImageUploadError] = useState<string | null>(null)
  const [isUploadingImage, setIsUploadingImage] = useState(false)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const uploadRequestRef = useRef(0)

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<CreateProductFormValues>({
    resolver: zodResolver(createProductSchema),
    defaultValues: {
      name: '',
      sku: '',
      regularPrice: 0,
      categoryId: '',
      totalQuantity: 0,
      imageUrl: '',
      description: '', shortDescription: '', latinName: '', potSize: '', height: '', unitOfMeasure: '',
      shape: '', origin: '', colorType: '', potType: '', slug: '', tags: '', brand: '', purchaseNote: '', shippingClass: '',
      salePrice: null, weightKg: null, lengthCm: null, widthCm: null, heightCm: null, lowStockAmount: null, position: null,
      backordersAllowed: false, published: true, featured: false, allowReviews: true,
    },
  })

  const watchedCategoryId = watch('categoryId')
  const watchedImageUrl = watch('imageUrl')
  const imageUrlRegistration = register('imageUrl')
  const isBusy = isUploadingImage || createProductMutation.isPending

  useEffect(() => {
    if (!selectedImage) {
      setImagePreview(null)
      return
    }

    const previewUrl = URL.createObjectURL(selectedImage)
    setImagePreview(previewUrl)
    return () => URL.revokeObjectURL(previewUrl)
  }, [selectedImage])

  const clearSelectedImage = () => {
    uploadRequestRef.current += 1
    setSelectedImage(null)
    setImageUploadError(null)
    if (imageInputRef.current) imageInputRef.current.value = ''
  }

  const resetDialog = () => {
    uploadRequestRef.current += 1
    setIsUploadingImage(false)
    setSelectedImage(null)
    setImageUploadError(null)
    if (imageInputRef.current) imageInputRef.current.value = ''
    reset()
  }

  const handleImageSelection = async (event: ChangeEvent<HTMLInputElement>) => {
    const image = event.target.files?.[0]
    if (!image) return

    const validationError = validateProductImage(image)
    if (validationError) {
      setImageUploadError(validationError)
      event.target.value = ''
      return
    }

    const requestId = ++uploadRequestRef.current
    setSelectedImage(image)
    setImageUploadError(null)
    setIsUploadingImage(true)

    try {
      const { imageUrl } = await uploadImageMutation.mutateAsync({ image })
      if (requestId !== uploadRequestRef.current) return
      setValue('imageUrl', imageUrl, { shouldDirty: true, shouldValidate: true })
    } catch (error) {
      if (requestId !== uploadRequestRef.current) return
      if (imageInputRef.current) imageInputRef.current.value = ''
      setImageUploadError(getErrorMessage(error, {
        context: 'create',
        fallback: 'Unable to upload the image. You can use an image URL instead.',
      }))
    } finally {
      if (requestId === uploadRequestRef.current) setIsUploadingImage(false)
    }
  }

  const onSubmit = async (values: CreateProductFormValues) => {
    if (isUploadingImage) return

    try {
      const { name, sku, categoryId, regularPrice, totalQuantity, ...optional } = values
      const details = Object.fromEntries(Object.entries(optional)
        .filter(([, value]) => value !== null && (typeof value !== 'string' || value.trim() !== ''))
        .map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value]))

      await createProductMutation.mutateAsync({ name, sku, categoryId, regularPrice, totalQuantity, ...details })

      toast.success('Product created successfully')
      setOpen(false)
      resetDialog()
      onCreate?.()
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'create' }))
    }
  }

  const isLoadingDependencies = categoriesQuery.isLoading
  const previewSource = selectedImage && !imageUploadError ? imagePreview : watchedImageUrl.trim()

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          setOpen(true)
          return
        }
        if (isBusy) return
        setOpen(false)
        resetDialog()
      }}
    >
      <DialogTrigger asChild>
        {children}
      </DialogTrigger>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
        onEscapeKeyDown={(event) => {
          if (isBusy) event.preventDefault()
        }}
        onPointerDownOutside={(event) => {
          if (isBusy) event.preventDefault()
        }}
      >
        <DialogHeader>
          <DialogTitle>Create Product</DialogTitle>
          <DialogDescription>Name, SKU, category and regular price are required. Other details are optional.</DialogDescription>
        </DialogHeader>

        {isLoadingDependencies ? (
          <p className="text-sm text-text-secondary">Loading categories...</p>
        ) : categoriesQuery.isError ? (
          <p className="rounded-lg border border-error/30 bg-error/5 px-3 py-2 text-sm text-error" role="alert">
            {getErrorMessage(categoriesQuery.error, { context: 'load' })}
          </p>
        ) : (
          <form className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
            <div className="grid gap-4 md:grid-cols-2">
              <FormField htmlFor="create-product-name" label="Product name (required)" error={errors.name?.message}>
                <Input
                  id="create-product-name"
                  placeholder="Enter product name"
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? 'create-product-name-error' : undefined}
                  disabled={isBusy}
                  {...register('name')}
                />
              </FormField>

              <FormField htmlFor="create-product-sku" label="SKU (required)" error={errors.sku?.message}>
                <Input
                  id="create-product-sku"
                  placeholder="Enter product SKU"
                  aria-invalid={Boolean(errors.sku)}
                  aria-describedby={errors.sku ? 'create-product-sku-error' : undefined}
                  disabled={isBusy}
                  {...register('sku')}
                />
              </FormField>

              <FormField htmlFor="create-product-price" label="Regular price (required)" error={errors.regularPrice?.message}>
                <Input
                  id="create-product-price"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  aria-invalid={Boolean(errors.regularPrice)}
                  aria-describedby={errors.regularPrice ? 'create-product-price-error' : undefined}
                  disabled={isBusy}
                  {...register('regularPrice', { valueAsNumber: true })}
                />
              </FormField>

              <FormField htmlFor="create-product-stock" label="Total quantity" error={errors.totalQuantity?.message}>
                <Input
                  id="create-product-stock"
                  type="number"
                  min="0"
                  placeholder="0"
                  aria-invalid={Boolean(errors.totalQuantity)}
                  aria-describedby={errors.totalQuantity ? 'create-product-stock-error' : undefined}
                  disabled={isBusy}
                  {...register('totalQuantity', { valueAsNumber: true })}
                />
              </FormField>

              <FormField htmlFor="create-product-category" label="Category (required)" error={errors.categoryId?.message}>
                <Select 
                  value={watchedCategoryId || ''} 
                  onValueChange={(value) => {
                    setValue('categoryId', value, { shouldValidate: true, shouldDirty: true })
                  }} 
                  disabled={isBusy}
                >
                  <SelectTrigger id="create-product-category" aria-invalid={Boolean(errors.categoryId)} aria-describedby={errors.categoryId ? 'create-product-category-error' : undefined}>
                    <SelectValue placeholder="Select a category" />
                  </SelectTrigger>
                  <SelectContent>
                    {categoriesQuery.data?.map((category) => (
                      <SelectItem key={category.id} value={category.id}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              <FormField htmlFor="create-product-imageUrl" label="Image URL (optional)" error={errors.imageUrl?.message}>
                <Input
                  required={false}
                  id="create-product-imageUrl"
                  placeholder="https://example.com/image.jpg"
                  aria-invalid={Boolean(errors.imageUrl)}
                  aria-describedby={errors.imageUrl ? 'create-product-imageUrl-error' : undefined}
                  disabled={isBusy}
                  {...imageUrlRegistration}
                  onChange={(event) => {
                    imageUrlRegistration.onChange(event)
                    clearSelectedImage()
                  }}
                />
              </FormField>

              <FormField
                htmlFor="create-product-image-file"
                label="Image file (optional)"
                hint="JPEG, PNG, or WebP up to 5 MB. The image uploads immediately and is linked when you create the product."
                error={imageUploadError ?? undefined}
              >
                <Input
                  ref={imageInputRef}
                  id="create-product-image-file"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  aria-invalid={Boolean(imageUploadError)}
                  aria-describedby={imageUploadError ? 'create-product-image-file-error' : undefined}
                  disabled={isBusy}
                  onChange={handleImageSelection}
                />
              </FormField>

              <div className="space-y-2 md:col-span-2" aria-busy={isUploadingImage}>
                <div className="space-y-2 text-sm text-text-secondary" role="status" aria-live="polite">
                  {isUploadingImage ? (
                    <>
                      <p>Uploading {selectedImage?.name ?? 'image'}...</p>
                      <progress className="h-2 w-full" aria-label="Uploading image" />
                    </>
                  ) : selectedImage && !imageUploadError ? (
                    <p>Image uploaded and ready to save.</p>
                  ) : null}
                </div>

                <div className="flex min-h-32 items-center justify-center rounded-lg border border-border bg-background p-3">
                  {previewSource ? (
                    <img src={previewSource} alt="Product image preview" className="max-h-48 w-full object-contain" />
                  ) : (
                    <p className="text-sm text-text-muted">No image preview</p>
                  )}
                </div>
              </div>
            </div>

            <details className="rounded-lg border border-border p-4">
              <summary className="cursor-pointer text-sm font-semibold">Additional product details (optional)</summary>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {([
                  ['slug', 'Slug'], ['description', 'Description'], ['shortDescription', 'Short description'],
                  ['latinName', 'Latin name'], ['potSize', 'Pot size'], ['height', 'Display height'],
                  ['unitOfMeasure', 'Unit of measure'], ['shape', 'Shape'], ['origin', 'Origin'],
                  ['colorType', 'Color type'], ['potType', 'Pot type'], ['tags', 'Tags'], ['brand', 'Brand'],
                  ['purchaseNote', 'Purchase note'], ['shippingClass', 'Shipping class'],
                ] as const).map(([field, label]) => (
                  <FormField key={field} htmlFor={`create-product-${field}`} label={label} error={errors[field]?.message}>
                    <Input id={`create-product-${field}`} disabled={isBusy} {...register(field)} />
                  </FormField>
                ))}
                {([
                  ['salePrice', 'Sale price', '0.01'], ['weightKg', 'Weight (kg)', '0.001'],
                  ['lengthCm', 'Length (cm)', '0.01'], ['widthCm', 'Width (cm)', '0.01'], ['heightCm', 'Height (cm)', '0.01'],
                  ['lowStockAmount', 'Low-stock threshold', '1'], ['position', 'Display position', '1'],
                ] as const).map(([field, label, step]) => (
                  <FormField key={field} htmlFor={`create-product-${field}`} label={label} error={errors[field]?.message}>
                    <Input id={`create-product-${field}`} type="number" step={step} aria-invalid={Boolean(errors[field])} aria-describedby={errors[field] ? `create-product-${field}-error` : undefined} disabled={isBusy} {...register(field, { setValueAs: parseOptionalNumberInput })} />
                  </FormField>
                ))}
                {([
                  ['backordersAllowed', 'Allow backorders'], ['published', 'Published'],
                  ['featured', 'Featured'], ['allowReviews', 'Allow reviews'],
                ] as const).map(([field, label]) => (
                  <label key={field} className="flex items-center gap-2 text-sm text-text-primary">
                    <input type="checkbox" disabled={isBusy} {...register(field)} />{label}
                  </label>
                ))}
              </div>
            </details>

            <DialogFormActions
              isSubmitting={isBusy}
              submitLabel="Create Product"
              submittingLabel={isUploadingImage ? 'Uploading...' : 'Creating...'}
              onCancel={() => {
                if (isBusy) return
                setOpen(false)
                resetDialog()
              }}
            />
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
