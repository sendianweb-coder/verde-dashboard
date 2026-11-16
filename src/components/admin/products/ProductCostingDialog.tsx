import { useEffect, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { DialogFormActions } from '@/components/shared/DialogFormActions'
import { FormField } from '@/components/shared/FormField'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useUpdateProductCosting } from '@/hooks/useProducts'
import { getErrorMessage } from '@/lib/errors'
import { updateProductCostingSchema, type UpdateProductCostingFormValues } from '@/lib/validators'
import type { Product } from '@/types/product'

interface ProductCostingDialogProps {
  product: Product
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ProductCostingDialog({ product, open, onOpenChange }: ProductCostingDialogProps) {
  const mutation = useUpdateProductCosting()
  const [discardOpen, setDiscardOpen] = useState(false)
  const wasOpen = useRef(false)
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<UpdateProductCostingFormValues>({
    resolver: zodResolver(updateProductCostingSchema),
  })

  useEffect(() => {
    if (open && !wasOpen.current) {
      reset({
        expectedUpdatedAt: product.updatedAt,
        costPrice: product.costPrice === null || product.costPrice === undefined ? null : Number(product.costPrice),
        sellingPrice: product.sellingPrice === null || product.sellingPrice === undefined ? null : Number(product.sellingPrice),
      })
    }
    wasOpen.current = open
  }, [open, product, reset])

  const requestClose = () => {
    if (isDirty) setDiscardOpen(true)
    else onOpenChange(false)
  }

  const submit = async (values: UpdateProductCostingFormValues) => {
    try {
      await mutation.mutateAsync({ id: product.id, payload: values })
      toast.success('Costing saved.')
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
        onConfirm={() => onOpenChange(false)}
      />
    </>
  )
}
