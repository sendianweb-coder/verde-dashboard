import type { ColumnDef } from '@tanstack/react-table'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'

import { EditProductDialog } from '@/components/admin/products/EditProductDialog'
import { ProductCostingDialog } from '@/components/admin/products/ProductCostingDialog'
import { PageHeader } from '@/components/layout/PageHeader'
import { DataTable } from '@/components/shared/DataTable'
import { EmptyState } from '@/components/shared/EmptyState'
import { PageSkeleton } from '@/components/shared/PageSkeleton'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAdjustStock, useProduct, useProductEditFields, useProductMovements } from '@/hooks/useProducts'
import { getErrorMessage } from '@/lib/errors'
import type { Product, ProductDecimal, StockMovement } from '@/types/product'

interface ProductDetailPageProps {
  backPath: string
  requestPath: string
  showStockAdjustment?: boolean
  canEdit?: boolean
  canEditCosting?: boolean
}

function formatMeasurement(value: ProductDecimal | null | undefined, unit: string) {
  return value === null || value === undefined ? null : `${value} ${unit}`
}

function formatPrice(value: ProductDecimal | null | undefined) {
  if (value === null || value === undefined) return 'Not provided'
  const price = Number(value)
  return Number.isFinite(price) ? `QAR ${price.toFixed(2)}` : 'Not provided'
}

function formatDate(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString() : 'Not provided'
}

function detailValue(value: string | number | null | undefined) {
  return value === null || value === undefined || String(value).trim() === '' ? 'Not provided' : String(value)
}

function getProductAttributes(product: Product) {
  return [
    { label: 'Category', value: product.category?.name },
    { label: 'Slug', value: product.slug },
    { label: 'Brand', value: product.brand },
    { label: 'Tags', value: product.tags },
    { label: 'Latin name', value: product.latinName },
    { label: 'Pot size', value: product.potSize },
    { label: 'Display height', value: product.height },
    { label: 'Unit of measure', value: product.unitOfMeasure },
    { label: 'Shape', value: product.shape },
    { label: 'Origin', value: product.origin },
    { label: 'Color type', value: product.colorType },
    { label: 'Pot type', value: product.potType },
    { label: 'Weight', value: formatMeasurement(product.weightKg, 'kg') },
    { label: 'Length', value: formatMeasurement(product.lengthCm, 'cm') },
    { label: 'Width', value: formatMeasurement(product.widthCm, 'cm') },
    { label: 'Height', value: formatMeasurement(product.heightCm, 'cm') },
  ].map((attribute) => ({ ...attribute, value: detailValue(attribute.value) }))
}

export function ProductDetailPage({ backPath, requestPath, showStockAdjustment = false, canEdit = false, canEditCosting = false }: ProductDetailPageProps) {
  const navigate = useNavigate()
  const { id = '' } = useParams()
  const [delta, setDelta] = useState(0)
  const [note, setNote] = useState('')
  const [editProductId, setEditProductId] = useState<string | null>(null)
  const [costingOpen, setCostingOpen] = useState(false)

  const productQuery = useProduct(id)
  const editFieldsQuery = useProductEditFields(id, canEdit)
  const movementsQuery = useProductMovements(id)
  const adjustStockMutation = useAdjustStock()

  const movementColumns = useMemo<Array<ColumnDef<StockMovement>>>(
    () => [
      { accessorKey: 'type', header: 'Type' },
      {
        id: 'actor',
        accessorFn: (movement) => movement.actor?.name ?? 'Unknown',
        header: 'Actor',
        cell: ({ row }) => <span>{row.original.actor?.name ?? 'Unknown'}</span>,
      },
      { accessorKey: 'delta', header: 'Delta' },
      {
        id: 'referenceId',
        accessorFn: (movement) => movement.requestReference ?? movement.referenceId ?? '',
        header: 'Reference',
        cell: ({ row }) => {
          const movement = row.original
          return movement.type === 'INTERNAL_USE' && movement.requestReference ? (
            <Link to={`${requestPath}/${movement.requestReference}`} className="rounded-sm text-brand-700 underline underline-offset-2 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2">
              Request {movement.requestReference}
            </Link>
          ) : <span>{movement.referenceId ?? '—'}</span>
        },
      },
      {
        accessorKey: 'createdAt',
        header: 'Date',
        cell: ({ row }) => <span>{new Date(row.original.createdAt).toLocaleString()}</span>,
      },
    ],
    [requestPath],
  )

  if (productQuery.isLoading || movementsQuery.isLoading) {
    return <PageSkeleton />
  }

  if (productQuery.isError) {
    return <EmptyState title="Unable to load product" description={getErrorMessage(productQuery.error, { context: 'load' })} />
  }

  const product = productQuery.data
  if (!product) {
    return <EmptyState title="Product not found" description="The selected product could not be loaded." />
  }

  const attributes = getProductAttributes(product)
  const publishingDetails = [
    { label: 'Regular price', value: formatPrice(product.regularPrice) },
    ...(canEdit ? [{ label: 'Sale price', value: editFieldsQuery.data ? formatPrice(editFieldsQuery.data.salePrice) : editFieldsQuery.isError ? 'Unavailable' : 'Loading…' }] : []),
    { label: 'Active', value: product.isActive ? 'Yes' : 'No' },
    { label: 'Published', value: product.published ? 'Yes' : 'No' },
    { label: 'Featured', value: product.featured ? 'Yes' : 'No' },
    { label: 'Catalog visibility', value: detailValue(product.catalogVisibility) },
    { label: 'Backorders', value: product.backordersAllowed ? 'Allowed' : 'Not allowed' },
    { label: 'Low-stock threshold', value: detailValue(product.lowStockAmount) },
    { label: 'Customer reviews', value: product.allowReviews ? 'Allowed' : 'Not allowed' },
    { label: 'Display position', value: detailValue(product.position) },
    { label: 'Purchase note', value: detailValue(product.purchaseNote) },
    { label: 'Shipping class', value: detailValue(product.shippingClass) },
  ]
  const costingDetails = [
    { label: 'Cost price', value: formatPrice(product.costPrice) },
    { label: 'Selling price', value: formatPrice(product.sellingPrice) },
    { label: 'Cost method', value: detailValue(product.costMethod) },
  ]
  const recordDetails = [
    { label: 'Product ID', value: product.id },
    { label: 'WooCommerce ID', value: detailValue(product.woocommerceId) },
    { label: 'Created', value: formatDate(product.createdAt) },
    { label: 'Last updated', value: formatDate(product.updatedAt) },
    { label: 'Last synced', value: formatDate(product.lastSyncedAt) },
  ]

  const handleAdjustStock = async () => {
    try {
      await adjustStockMutation.mutateAsync({
        id: product.id,
        payload: {
          delta,
          note,
        },
      })

      toast.success('Stock adjusted successfully')
      setDelta(0)
      setNote('')
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'stock' }))
    }
  }

  return (
    <section className="space-y-6">
      <PageHeader
        title={product.name}
        subtitle={`SKU ${product.sku} · ${product.category?.name ?? 'Uncategorized'}`}
        action={
          <div className="flex flex-wrap gap-2">
            {showStockAdjustment ? <Button asChild variant="outline"><a href="#product-stock-adjustment">Adjust stock</a></Button> : null}
            {canEdit && productQuery.data ? <Button type="button" onClick={() => setEditProductId(productQuery.data!.id)}>Edit product</Button> : null}
            <Button type="button" variant="secondary" onClick={() => navigate(backPath)}>Back</Button>
          </div>
        }
      />

      <section className="grid gap-4 sm:grid-cols-[minmax(10rem,0.4fr)_1fr]">
        <article className="flex min-h-44 items-center justify-center rounded-xl border border-border bg-surface-raised p-4">
          {product.imageUrl ? <img src={product.imageUrl} alt={`${product.name} product`} className="max-h-56 w-full object-contain" /> : <p className="text-sm text-text-muted">Image: Not provided</p>}
        </article>
        <div className="grid gap-4 sm:grid-cols-3">
          <article className="rounded-xl border border-border bg-surface-raised p-5">
          <p className="text-sm text-text-secondary">Total quantity</p>
          <p className="mt-2 text-3xl font-bold text-text-primary">{product.totalQuantity}</p>
        </article>
        <article className="rounded-xl border border-border bg-surface-raised p-5">
          <p className="text-sm text-text-secondary">Reserved quantity</p>
          <p className="mt-2 text-3xl font-bold text-text-primary">{product.reservedQuantity}</p>
        </article>
          <article className="rounded-xl border border-border bg-surface-raised p-5">
            <p className="text-sm text-text-secondary">Available quantity</p>
            <p className="mt-2 text-3xl font-bold text-text-primary">{product.availableQuantity}</p>
          </article>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <article className="rounded-xl border border-border bg-surface-raised p-5">
          <h2 className="text-lg font-semibold text-text-primary">Descriptions</h2>
          <dl className="mt-3 space-y-4">
            <div>
              <dt className="text-xs font-medium text-text-secondary">Description</dt>
              <dd className="mt-1 whitespace-pre-line text-sm leading-6 text-text-primary">{detailValue(product.description)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-text-secondary">Short description</dt>
              <dd className="mt-1 whitespace-pre-line text-sm leading-6 text-text-primary">{detailValue(product.shortDescription)}</dd>
            </div>
          </dl>
        </article>

        <article className="rounded-xl border border-border bg-surface-raised p-5">
          <h2 className="text-lg font-semibold text-text-primary">Specifications</h2>
          <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
            {attributes.map((attribute) => (
              <div key={attribute.label} className="min-w-0">
                <dt className="text-xs font-medium text-text-secondary">{attribute.label}</dt>
                <dd className="mt-0.5 break-words text-sm text-text-primary">{attribute.value}</dd>
              </div>
            ))}
          </dl>
        </article>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <article className="rounded-xl border border-border bg-surface-raised p-5">
          <h2 className="text-lg font-semibold text-text-primary">Catalog and pricing</h2>
          <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
            {publishingDetails.map((item) => (
              <div key={item.label} className="min-w-0">
                <dt className="text-xs font-medium text-text-secondary">{item.label}</dt>
                <dd className="mt-0.5 break-words text-sm text-text-primary">{item.value}</dd>
              </div>
            ))}
          </dl>
        </article>

        {product.costPrice !== undefined || product.sellingPrice !== undefined || product.costMethod ? (
          <article className="rounded-xl border border-border bg-surface-raised p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-text-primary">Costing</h2>
              {canEditCosting ? <Button type="button" size="sm" variant="secondary" onClick={() => setCostingOpen(true)}>Edit costing</Button> : null}
            </div>
            <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              {costingDetails.map((item) => (
                <div key={item.label} className="min-w-0">
                  <dt className="text-xs font-medium text-text-secondary">{item.label}</dt>
                  <dd className="mt-0.5 break-words text-sm text-text-primary">{item.value}</dd>
                </div>
              ))}
            </dl>
          </article>
        ) : null}
      </section>

      <details className="rounded-xl border border-border bg-surface-raised p-5">
        <summary className="cursor-pointer text-lg font-semibold text-text-primary">Record metadata</summary>
        <dl className="mt-4 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          {recordDetails.map((item) => (
            <div key={item.label} className="min-w-0">
              <dt className="text-xs font-medium text-text-secondary">{item.label}</dt>
              <dd className="mt-0.5 break-all text-sm text-text-primary">{item.value}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {(['attributes', 'meta'] as const).map((field) => (
            <div key={field}>
              <h3 className="text-xs font-medium capitalize text-text-secondary">{field} JSON</h3>
              <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-background p-3 text-xs text-text-primary">{product[field] ? JSON.stringify(product[field], null, 2) : 'Not provided'}</pre>
            </div>
          ))}
        </div>
      </details>

      {showStockAdjustment ? (
        <section id="product-stock-adjustment" className="scroll-mt-6 rounded-xl border border-border bg-surface-raised p-5">
          <h2 className="text-lg font-semibold text-text-primary">Stock adjustment</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-[180px_1fr_auto]">
            <Input type="number" value={delta} onChange={(event) => setDelta(Number(event.target.value))} />
            <Input placeholder="Adjustment note" value={note} onChange={(event) => setNote(event.target.value)} />
            <Button type="button" onClick={handleAdjustStock} disabled={adjustStockMutation.isPending || !note.trim()}>
              {adjustStockMutation.isPending ? 'Saving...' : 'Apply'}
            </Button>
          </div>
        </section>
      ) : null}

      {canEdit && editProductId ? <EditProductDialog open productId={editProductId} onOpenChange={(open) => { if (!open) setEditProductId(null) }} /> : null}
      {canEditCosting ? <ProductCostingDialog product={product} open={costingOpen} onOpenChange={setCostingOpen} /> : null}

      <section>
        <h2 className="mb-3 text-lg font-semibold text-text-primary">Movement history</h2>
        <DataTable
          data={movementsQuery.data ?? []}
          columns={movementColumns}
          isLoading={movementsQuery.isLoading}
          hasError={movementsQuery.isError}
          errorDescription={getErrorMessage(movementsQuery.error, { context: 'load' })}
          emptyTitle="No movements yet"
          emptyDescription="Stock movement entries will appear after product transactions."
        />
      </section>
    </section>
  )
}
