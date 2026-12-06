import { Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { toast } from 'sonner'

import { ProductQuantityControls } from '@/components/shared/RequestCatalog'
import { DialogFormActions } from '@/components/shared/DialogFormActions'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { useProducts } from '@/hooks/useProducts'
import { useUpdateRequest } from '@/hooks/useRequests'
import { getErrorMessage } from '@/lib/errors'
import { hasQuantityScale, MIN_QUANTITY } from '@/lib/quantity'
import {
  requestItemsEditDescription,
  requestItemsEditSuccessMessage,
  reservedQuantityForItem,
  resolveRequestItemsEditOutcome,
  type RequestItemsEditMode,
} from '@/lib/requestEdit'
import type { InternalRequest } from '@/types/request'

interface EditableRequestItem {
  productId: string
  quantity: number
}

interface RequestItemsEditorProps {
  request: InternalRequest
  mode: RequestItemsEditMode
  trigger: ReactNode
}

export function RequestItemsEditor({ request, mode, trigger }: RequestItemsEditorProps) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<EditableRequestItem[]>(() => request.items.map((item) => ({ productId: item.product.id, quantity: item.quantity })))
  const [error, setError] = useState<string | null>(null)
  const productsQuery = useProducts(undefined, { enabled: open })
  const updateRequest = useUpdateRequest()
  const outcome = resolveRequestItemsEditOutcome(request.status, mode)

  const products = productsQuery.data ?? []
  const productsById = new Map(products.map((product) => [product.id, product]))
  const reservedByProduct = new Map<string, number>()
  for (const item of request.items) {
    const reserved = reservedQuantityForItem(request.status, item)
    if (reserved > 0) {
      reservedByProduct.set(item.product.id, (reservedByProduct.get(item.product.id) ?? 0) + reserved)
    }
  }

  const availableToRequest = (productId: string) => {
    // List responses omit currentStock, so fall back to the product snapshot both shapes carry.
    const liveAvailable = productsById.get(productId)?.availableQuantity
      ?? request.items.find((item) => item.product.id === productId)?.product.availableQuantity
      ?? 0
    return liveAvailable + (reservedByProduct.get(productId) ?? 0)
  }

  const openEditor = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (nextOpen) {
      setItems(request.items.map((item) => ({ productId: item.product.id, quantity: item.quantity })))
      setError(null)
    }
  }

  const updateItem = (index: number, patch: Partial<EditableRequestItem>) => {
    setItems((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)))
  }

  const removeItem = (index: number) => {
    setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))
  }

  const addItem = () => {
    const usedProductIds = new Set(items.map((item) => item.productId))
    const nextProduct = products.find((product) => product.isActive && product.availableQuantity > 0 && !usedProductIds.has(product.id))
    setItems((current) => [...current, { productId: nextProduct?.id ?? '', quantity: 1 }])
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()

    if (items.length === 0) {
      setError('Add at least one product to the request.')
      return
    }
    if (items.some((item) => !item.productId)) {
      setError('Choose a product for every line.')
      return
    }
    if (new Set(items.map((item) => item.productId)).size !== items.length) {
      setError('Each product can only be added once.')
      return
    }
    if (items.some((item) => !Number.isFinite(item.quantity) || item.quantity < MIN_QUANTITY || !hasQuantityScale(item.quantity))) {
      setError('Quantities must be greater than zero with up to 3 decimal places.')
      return
    }

    const overStock = items.find((item) => item.quantity > availableToRequest(item.productId))
    if (overStock) {
      setError(`Quantity for ${productsById.get(overStock.productId)?.name ?? 'a product'} exceeds the stock available to this request.`)
      return
    }

    try {
      await updateRequest.mutateAsync({
        id: request.id,
        payload: { items: items.map(({ productId, quantity }) => ({ productId, quantity })) },
      })
      toast.success(requestItemsEditSuccessMessage[outcome])
      setOpen(false)
    } catch (mutationError) {
      toast.error(getErrorMessage(mutationError, { context: 'update' }))
    }
  }

  return (
    <Dialog open={open} onOpenChange={openEditor}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit request items</DialogTitle>
          <DialogDescription>{requestItemsEditDescription[outcome]}</DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={submit}>
          {productsQuery.isError ? (
            <p className="rounded-lg border border-error/30 bg-error/5 px-3 py-2 text-sm text-error" role="alert">
              {getErrorMessage(productsQuery.error, { context: 'load' })}
            </p>
          ) : null}

          <div className="space-y-3">
            {items.map((item, index) => {
              const selectedProduct = productsById.get(item.productId)
              const selectedProductIds = new Set(items.filter((_, itemIndex) => itemIndex !== index).map((currentItem) => currentItem.productId))
              const maxQuantity = availableToRequest(item.productId)

              return (
                <article key={index} className="grid gap-3 rounded-lg border border-border bg-background p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
                  <div>
                    <label htmlFor={`request-edit-product-${index}`} className="mb-1.5 block text-xs font-medium text-text-secondary">
                      Product
                    </label>
                    <select
                      id={`request-edit-product-${index}`}
                      className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-text-primary focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600"
                      value={item.productId}
                      onChange={(event) => updateItem(index, { productId: event.target.value, quantity: 1 })}
                    >
                      <option value="">Select product</option>
                      {item.productId && !selectedProduct ? (
                        <option value={item.productId}>
                          {request.items.find((requestItem) => requestItem.product.id === item.productId)?.product.name ?? item.productId}
                        </option>
                      ) : null}
                      {products
                        .filter((product) => product.id === item.productId || (product.isActive && product.availableQuantity > 0 && !selectedProductIds.has(product.id)))
                        .map((product) => (
                          <option key={product.id} value={product.id}>
                            {product.name}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <p className="mb-1.5 text-xs font-medium text-text-secondary">Quantity</p>
                    <ProductQuantityControls
                      quantity={item.quantity}
                      maxQuantity={item.productId ? maxQuantity : undefined}
                      onQuantityChange={(quantity) => updateItem(index, { quantity })}
                    />
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="text-text-muted hover:text-error"
                    onClick={() => removeItem(index)}
                    aria-label={`Remove ${selectedProduct?.name ?? 'item'}`}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </article>
              )
            })}
          </div>

          <Button type="button" variant="secondary" onClick={addItem} disabled={productsQuery.isLoading}>
            <Plus className="size-4" />
            Add product
          </Button>

          {error ? (
            <p className="rounded-lg border border-error/30 bg-error/5 px-3 py-2 text-sm text-error" role="alert">
              {error}
            </p>
          ) : null}

          <DialogFormActions
            isSubmitting={updateRequest.isPending}
            submitLabel="Save item changes"
            submittingLabel="Saving..."
            onCancel={() => setOpen(false)}
          />
        </form>
      </DialogContent>
    </Dialog>
  )
}
