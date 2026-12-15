import { useEffect, useMemo, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { DialogFormActions } from '@/components/shared/DialogFormActions'
import { FormField } from '@/components/shared/FormField'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useUpdateProductCosting } from '@/hooks/useProducts'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { getErrorMessage } from '@/lib/errors'
import { updateProductCostingSchema, type UpdateProductCostingFormValues } from '@/lib/validators'
import type { Product } from '@/types/product'

interface ProductCostingDialogProps {
  product: Product
  open: boolean
  onOpenChange: (open: boolean) => void
}

const getCostingDefaults = (product: Product): UpdateProductCostingFormValues => ({
  expectedUpdatedAt: product.updatedAt,
  costPrice: product.costPrice === null || product.costPrice === undefined ? null : Number(product.costPrice),
  sellingPrice: product.sellingPrice === null || product.sellingPrice === undefined ? null : Number(product.sellingPrice),
})

function validateCostingDraft(value: unknown): UpdateProductCostingFormValues | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as Partial<UpdateProductCostingFormValues>
  const isPrice = (price: unknown) => price === null || typeof price === 'number' && Number.isFinite(price)
  return typeof candidate.expectedUpdatedAt === 'string' && isPrice(candidate.costPrice) && isPrice(candidate.sellingPrice)
    ? candidate as UpdateProductCostingFormValues
    : null
}

export function ProductCostingDialog({ product, open, onOpenChange }: ProductCostingDialogProps) {
  const mutation = useUpdateProductCosting()
  const [discardOpen, setDiscardOpen] = useState(false)
  const wasOpen = useRef(false)
  const resetting = useRef(false)
  const initialValues = useMemo(() => getCostingDefaults(product), [product])
  const [draft, setDraft, clearDraft, draftRestored] = usePageSessionState(`product-costing-draft:${product.id}`, initialValues, true, validateCostingDraft)
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors, isDirty },
  } = useForm<UpdateProductCostingFormValues>({
    resolver: zodResolver(updateProductCostingSchema),
    defaultValues: initialValues,
  })

  const watchedValues = useWatch({ control })
  useEffect(() => {
    if (open && !wasOpen.current) {
      resetting.current = true
      reset(draftRestored ? draft : initialValues, { keepDefaultValues: draftRestored })
      queueMicrotask(() => { resetting.current = false })
    }
    wasOpen.current = open
  }, [draft, draftRestored, initialValues, open, reset])

  useEffect(() => {
    if (!open || resetting.current) return
    const safe = validateCostingDraft(watchedValues)
    if (!safe) return
    const hasChanges = safe.expectedUpdatedAt !== initialValues.expectedUpdatedAt || safe.costPrice !== initialValues.costPrice || safe.sellingPrice !== initialValues.sellingPrice
    if (!hasChanges) {
      if (JSON.stringify(draft) !== JSON.stringify(initialValues)) clearDraft()
      return
    }
    if (JSON.stringify(draft) !== JSON.stringify(safe)) setDraft(safe)
  }, [clearDraft, draft, initialValues, open, setDraft, watchedValues])

  const expectedUpdatedAt = watchedValues?.expectedUpdatedAt
  const hasStaleBaseline = Boolean(expectedUpdatedAt && expectedUpdatedAt !== product.updatedAt)
  const closeEditor = () => {
    clearDraft()
    onOpenChange(false)
  }
  const reloadLatest = () => {
    reset(initialValues)
    clearDraft()
  }

  const requestClose = () => {
    if (isDirty) setDiscardOpen(true)
    else closeEditor()
  }

  const submit = async (values: UpdateProductCostingFormValues) => {
    if (values.expectedUpdatedAt !== product.updatedAt) {
      toast.error('Product costing changed elsewhere. Reload saved values before saving; your draft remains here.')
      return
    }
    try {
      await mutation.mutateAsync({ id: product.id, payload: values })
      toast.success('Costing saved.')
      clearDraft()
      onOpenChange(false)
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'update' }))
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(nextOpen) => nextOpen ? onOpenChange(true) : requestClose()}>
        <DialogContent className="w-[calc(100%-1rem)] sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit product costing</DialogTitle>
            <DialogDescription>Costing saves independently from catalog and stock changes.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={handleSubmit(submit)} noValidate>
            {hasStaleBaseline ? <div className="space-y-2 rounded-lg border border-warning/50 bg-pending-bg p-3 text-sm text-pending-text" role="alert"><p>Product costing changed elsewhere. Your retained draft is based on an older version and cannot be saved until you reload saved values.</p><Button type="button" variant="secondary" size="sm" disabled={mutation.isPending} onClick={reloadLatest}>Reload saved values</Button></div> : null}
            <FormField htmlFor="product-cost-price" label="Cost price" hint="Leave blank to clear the cost price." error={errors.costPrice?.message}>
              <Input id="product-cost-price" type="number" min="0" step="0.01" aria-invalid={Boolean(errors.costPrice)} aria-describedby={errors.costPrice ? 'product-cost-price-error' : undefined} disabled={mutation.isPending} {...register('costPrice', { setValueAs: (value) => value === '' ? null : Number(value) })} />
            </FormField>
            <FormField htmlFor="product-selling-price" label="Selling price" hint="Leave blank to clear the selling price." error={errors.sellingPrice?.message}>
              <Input id="product-selling-price" type="number" min="0" step="0.01" aria-invalid={Boolean(errors.sellingPrice)} aria-describedby={errors.sellingPrice ? 'product-selling-price-error' : undefined} disabled={mutation.isPending} {...register('sellingPrice', { setValueAs: (value) => value === '' ? null : Number(value) })} />
            </FormField>
            <DialogFormActions isSubmitting={mutation.isPending} submitLabel="Save costing" submittingLabel="Saving costing..." onCancel={requestClose} />
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title="Discard costing changes?"
        description="Your unsaved costing changes will be discarded."
        variant="warning"
        confirmLabel="Discard changes"
        onConfirm={closeEditor}
      />
    </>
  )
}
