import type { ColumnDef, SortingState } from '@tanstack/react-table'
import { ArrowLeft, Copy, Download, ImagePlus, Package, Pencil, SlidersHorizontal, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { toast } from 'sonner'

import { EditProductDialog } from '@/components/admin/products/EditProductDialog'
import { ProductCostingDialog } from '@/components/admin/products/ProductCostingDialog'
import { DataTable } from '@/components/shared/DataTable'
import { EmptyState } from '@/components/shared/EmptyState'
import { PageSkeleton } from '@/components/shared/PageSkeleton'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useAdjustStock, useProduct, useProductMovements } from '@/hooks/useProducts'
import { getErrorMessage } from '@/lib/errors'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { getSafeProductsReturnUrl } from '@/lib/productsListState'
import { hasAdminPowers } from '@/lib/roles'
import { filterMovements, movementsCsv, stockAdjustmentError, stockAllocation, type MovementFilter } from '@/lib/productDetail/helpers'
import { subtractQuantities } from '@/lib/quantity'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import type { Product, ProductDecimal, StockMovement } from '@/types/product'

interface ProductDetailPageProps {
  backPath: string
  requestPath: string
  showStockAdjustment?: boolean
  canEdit?: boolean
  canEditCosting?: boolean
}

const ZOOM_MIN = 1
const ZOOM_MAX = 4
const ZOOM_STEP = 0.5

function formatMeasurement(value: ProductDecimal | null | undefined, unit: string) {
  return value === null || value === undefined ? null : `${value} ${unit}`
}

function formatPrice(value: ProductDecimal | null | undefined) {
  if (value === null || value === undefined) return '--'
  const price = Number(value)
  return Number.isFinite(price) ? `QAR ${price.toFixed(2)}` : '--'
}

function formatDate(value: string | null | undefined) {
  return value ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value)) : '--'
}

function detailValue(value: string | number | null | undefined) {
  return value === null || value === undefined || String(value).trim() === '' ? '--' : String(value)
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
    { label: 'Variety', value: product.variety },
    { label: 'Grade', value: product.grade },
    { label: 'Supplier', value: product.supplierName },
    { label: 'Weight', value: formatMeasurement(product.weightKg, 'kg') },
    { label: 'Length', value: formatMeasurement(product.lengthCm, 'cm') },
    { label: 'Width', value: formatMeasurement(product.widthCm, 'cm') },
    { label: 'Height', value: formatMeasurement(product.heightCm, 'cm') },
  ].map((attribute) => ({ ...attribute, value: detailValue(attribute.value) }))
}

export function ProductDetailPage({ backPath, requestPath, showStockAdjustment = false, canEdit: allowEdit = false, canEditCosting: allowEditCosting = false }: ProductDetailPageProps) {
  const { id = '' } = useParams()
  const location = useLocation()
  const navigationState = location.state && typeof location.state === 'object'
    ? location.state as { returnTo?: unknown; fromProductsList?: unknown }
    : null
  const returnTo = getSafeProductsReturnUrl(navigationState?.returnTo, backPath, window.location.origin)
  const hasSafeReturnContext = navigationState?.fromProductsList === true && navigationState.returnTo === returnTo
  const role = useAuthStore((state) => state.user?.role)
  const [adjustDraft, setAdjustDraft, clearAdjustDraft] = usePageSessionState(`product-stock-adjust:${id}`, { delta: '', note: '' }, true, (value) => value && typeof value === 'object' && !Array.isArray(value) && typeof (value as { delta?: unknown }).delta === 'string' && typeof (value as { note?: unknown }).note === 'string' ? { delta: (value as { delta: string }).delta, note: (value as { note: string }).note } : null)
  const delta = adjustDraft.delta
  const note = adjustDraft.note
  const setDelta = (value: string) => setAdjustDraft((current) => ({ ...current, delta: value }))
  const setNote = (value: string) => setAdjustDraft((current) => ({ ...current, note: value }))
  const [imageOpen, setImageOpen] = useState(false)
  const [zoom, setZoom] = useState(ZOOM_MIN)
  const [adjustOpen, setAdjustOpen] = useState(false)
  const adjustTriggerRef = useRef<HTMLButtonElement>(null)
  const zoomTriggerRef = useRef<HTMLButtonElement>(null)
  const imageScrollerRef = useRef<HTMLDivElement>(null)

  // Keep the zoomed image centered on the area being inspected instead of its top-left corner.
  useEffect(() => {
    const scroller = imageScrollerRef.current
    if (imageOpen && scroller) {
      scroller.scrollLeft = (scroller.scrollWidth - scroller.clientWidth) / 2
      scroller.scrollTop = (scroller.scrollHeight - scroller.clientHeight) / 2
    }
  }, [zoom, imageOpen])
  const [adjustError, setAdjustError] = useState<string | null>(null)
  const [browse, setBrowse] = usePageSessionState(`product-detail-browse:${id}`, { tab: 'overview', search: '', pageIndex: 0, sorting: [{ id: 'createdAt', desc: true }] as SortingState, movementFilter: 'all' as MovementFilter }, true, (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    const candidate = value as { tab?: unknown; search?: unknown; pageIndex?: unknown; sorting?: unknown; movementFilter?: unknown }
    if (typeof candidate.search !== 'string' || !Number.isSafeInteger(candidate.pageIndex) || (candidate.pageIndex as number) < 0) return null
    const tabs = ['overview', 'specifications', 'pricing', 'activity', 'requests']
    const sorting = Array.isArray(candidate.sorting) ? candidate.sorting.filter((item): item is { id: string; desc: boolean } => Boolean(item) && typeof item === 'object' && ['type', 'actor', 'delta', 'note', 'referenceId', 'createdAt'].includes(String((item as { id?: unknown }).id)) && typeof (item as { desc?: unknown }).desc === 'boolean') : [{ id: 'createdAt', desc: true }]
    return { tab: tabs.includes(String(candidate.tab)) ? String(candidate.tab) : 'overview', search: candidate.search, pageIndex: candidate.pageIndex as number, sorting, movementFilter: ['all', 'in', 'out', 'zero'].includes(String(candidate.movementFilter)) ? candidate.movementFilter as MovementFilter : 'all' }
  })
  const tab = browse.tab
  const search = browse.search
  const pageIndex = browse.pageIndex
  const sorting = browse.sorting
  const movementFilter = browse.movementFilter
  const setTab = (value: string) => setBrowse((current) => ({ ...current, tab: value }))
  const setSearch = (value: string) => setBrowse((current) => ({ ...current, search: value, pageIndex: 0 }))
  const setPageIndex = (value: number) => setBrowse((current) => ({ ...current, pageIndex: value }))
  const setSorting = (value: SortingState | ((old: SortingState) => SortingState)) => setBrowse((current) => ({ ...current, sorting: typeof value === 'function' ? value(current.sorting) : value }))
  const setMovementFilter = (value: MovementFilter) => setBrowse((current) => ({ ...current, movementFilter: value, pageIndex: 0 }))
  const [editProductId, setEditProductId] = useState<string | null>(null)
  const [costingOpen, setCostingOpen] = useState(false)

  const productQuery = useProduct(id)
  const movementsQuery = useProductMovements(id)
  const adjustStockMutation = useAdjustStock()
  const movements = useMemo(() => filterMovements(movementsQuery.data ?? [], search, movementFilter), [movementsQuery.data, search, movementFilter])

  const movementColumns = useMemo<Array<ColumnDef<StockMovement>>>(
    () => [
      { accessorKey: 'type', header: 'Type', cell: ({ row }) => <span className="rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium">{row.original.type.replaceAll('_', ' ')}</span> },
      {
        id: 'actor',
        accessorFn: (movement) => movement.actor?.name ?? 'Unknown',
        header: 'Actor',
        cell: ({ row }) => <span>{row.original.actor?.name ?? 'Unknown'}</span>,
      },
      { accessorKey: 'delta', header: 'Delta', cell: ({ row }) => <span className={cn('font-medium tabular-nums', row.original.delta > 0 && 'text-brand-700')}>{row.original.delta > 0 ? '+' : ''}{row.original.delta}</span> },
      { accessorKey: 'note', header: 'Note', cell: ({ row }) => <span className="block max-w-64 whitespace-pre-wrap break-words text-text-secondary">{detailValue(row.original.note)}</span> },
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
        cell: ({ row }) => <span className="whitespace-nowrap text-xs tabular-nums text-text-secondary">{formatDate(row.original.createdAt)}</span>,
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

  const canEdit = allowEdit && product.isActive
  const canEditCosting = allowEditCosting && product.isActive
  const attributes = getProductAttributes(product)
  const publishingDetails = [
    { label: 'Regular price', value: formatPrice(product.regularPrice) },
    { label: 'Sale price', value: formatPrice(product.salePrice) },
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

  const requestReferences = [...new Set((movementsQuery.data ?? []).filter((movement) => movement.type === 'INTERNAL_USE' && movement.requestReference).map((movement) => movement.requestReference!))]
  const allocation = stockAllocation(product.totalQuantity, product.reservedQuantity, product.availableQuantity)
  const tabs = [['overview', 'Overview'], ['specifications', 'Specifications'], ['pricing', 'Pricing & catalog'], ['activity', 'Activity'], ['requests', 'Related requests']]
  const validationError = stockAdjustmentError(delta, note, product.totalQuantity, product.reservedQuantity)
  const canViewCosting = hasAdminPowers(role) && (product.costPrice !== undefined || product.sellingPrice !== undefined || Boolean(product.costMethod))

  const exportMovements = () => {
    const url = URL.createObjectURL(new Blob(['\uFEFF', movementsCsv(movements)], { type: 'text/csv;charset=utf-8;' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'product-movements.csv'
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  const handleAdjustStock = async () => {
    if (validationError) { setAdjustError(validationError); return }
    setAdjustError(null)
    try {
      await adjustStockMutation.mutateAsync({
        id: product.id,
        payload: {
          delta: Number(delta),
          note: note.trim(),
        },
      })

      toast.success('Stock adjusted successfully')
      clearAdjustDraft()
      setAdjustOpen(false)
    } catch (error) {
      setAdjustError(getErrorMessage(error, { context: 'stock' }))
    }
  }

  return (
    <section className="space-y-5">
      <header className="space-y-3">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm text-text-secondary">
          <Link to={returnTo} state={hasSafeReturnContext ? { restoreProductsScroll: true } : undefined} className="inline-flex items-center gap-1 rounded-sm hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"><ArrowLeft className="size-4" aria-hidden="true" />Products</Link>
          <span aria-hidden="true">/</span><span className="min-w-0 truncate" aria-current="page">{product.name}</span>
        </nav>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <h1 className="break-words text-2xl font-semibold text-text-primary">{product.name}</h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
              <span className="break-all">SKU {product.sku}</span>
              <Button type="button" size="icon" variant="ghost" className="size-7" aria-label="Copy SKU" onClick={async () => { try { await navigator.clipboard.writeText(product.sku); toast.success('SKU copied') } catch { toast.error('Unable to copy SKU. Select and copy the SKU manually.') } }}><Copy className="size-3.5" aria-hidden="true" /></Button>
              <span className={cn('rounded-md border px-2 py-0.5', product.isActive ? 'border-brand-100 bg-brand-50 text-brand-700' : 'border-border bg-surface')}>{product.isActive ? 'Active' : 'Inactive'}</span>
              <span className="rounded-md border border-border bg-surface px-2 py-0.5">{product.published ? 'Published' : 'Unpublished'}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {showStockAdjustment ? <Button ref={adjustTriggerRef} type="button" variant="outline" onClick={() => { setAdjustError(null); setAdjustOpen(true) }}><SlidersHorizontal className="mr-2 size-4" aria-hidden="true" />Adjust stock</Button> : null}
            {canEdit ? <Button type="button" onClick={() => setEditProductId(product.id)}><Pencil className="mr-2 size-4" aria-hidden="true" />Edit product</Button> : null}
          </div>
        </div>
      </header>
      <div className="grid items-start gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">
        <aside aria-label="Product summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
          <section className="overflow-hidden rounded-xl border border-border bg-surface-raised">
            <div className="relative flex h-56 items-center justify-center border-b border-border bg-surface p-5">
              {product.imageUrl ? <img src={product.imageUrl} alt={product.name} className="h-full max-w-full rounded-lg object-contain outline outline-1 outline-black/10" /> : <div className="text-center text-text-muted"><Package className="mx-auto mb-2 size-10" aria-hidden="true" /><p className="text-sm">No product image</p></div>}
              {product.imageUrl ? (
                <Button ref={zoomTriggerRef} type="button" size="icon" variant="secondary" className="absolute right-3 top-3 size-10 rounded-xl bg-surface-raised hover:bg-surface" aria-label="Zoom product image" title="Zoom image" onClick={() => { setZoom(ZOOM_MIN); setImageOpen(true) }}><ZoomIn className="size-4" aria-hidden="true" /></Button>
              ) : canEdit ? (
                <Button type="button" size="sm" variant="secondary" className="absolute right-3 top-3 gap-1.5 rounded-xl bg-surface-raised hover:bg-surface" onClick={() => setEditProductId(product.id)}><ImagePlus className="size-4" aria-hidden="true" />Add image</Button>
              ) : null}
            </div>
            <div className="p-5"><h2 className="text-sm font-semibold">Product identity</h2><DetailList items={attributes.filter((item) => ['Category', 'Brand', 'Latin name', 'Unit of measure', 'Origin'].includes(item.label))} /></div>
          </section>
          <section className="rounded-xl border border-border bg-surface-raised p-5"><h2 className="text-sm font-semibold">Catalog status</h2><DetailList items={publishingDetails.filter((item) => ['Published', 'Featured', 'Catalog visibility', 'Backorders'].includes(item.label))} /><Button type="button" variant="link" className="mt-2 h-auto p-0 text-xs" onClick={() => setTab('pricing')}>View catalog settings</Button></section>
        </aside>
        <div className="min-w-0 space-y-5">
          <section className="rounded-xl border border-border bg-surface-raised p-5" aria-label="Inventory overview">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="text-base font-semibold">Inventory overview</h2><p className="mt-1 text-xs text-text-secondary">Current quantities · Unit: {product.unitOfMeasure ?? 'Not specified'}</p></div><span className="rounded-md border border-border bg-surface px-2 py-1 text-xs">{product.stockStatus === 'instock' ? 'In stock' : product.stockStatus === 'outofstock' ? 'Out of stock' : 'Stock status not set'}</span></div>
            <dl className="my-5 grid grid-cols-3 gap-3">{[{ label: 'Total quantity', value: product.totalQuantity }, { label: 'Reserved quantity', value: product.reservedQuantity }, { label: 'Available quantity', value: product.availableQuantity }].map((item) => <div key={item.label}><dt className="text-xs text-text-secondary">{item.label}</dt><dd className={cn('mt-2 text-2xl font-semibold tabular-nums sm:text-3xl', item.label === 'Available quantity' && item.value > 0 && 'text-brand-700')}>{item.value}</dd></div>)}</dl>
            {allocation ? <div><div role="img" aria-label={`${allocation.availablePercent.toFixed(1)}% available, ${allocation.reservedPercent.toFixed(1)}% reserved`} className="flex h-2 overflow-hidden rounded-full bg-surface"><div className="bg-brand-600" style={{ width: `${allocation.availablePercent}%` }} /><div className="bg-text-muted" style={{ width: `${allocation.reservedPercent}%` }} /></div><p className="mt-2 text-xs tabular-nums text-text-secondary">{allocation.availablePercent.toFixed(1)}% available · {product.reservedQuantity} reserved</p></div> : <p className="text-xs text-text-secondary">{product.totalQuantity === 0 && product.reservedQuantity === 0 && product.availableQuantity === 0 ? 'No stock to allocate.' : 'Allocation unavailable: quantities do not balance.'}</p>}
          </section>
          <section className="overflow-hidden rounded-xl border border-border bg-surface-raised" aria-label="Product information">
            <div role="tablist" aria-label="Product information" className="flex overflow-x-auto border-b border-border px-3">
              {tabs.map(([value, label], index) => <button key={value} type="button" role="tab" id={`product-tab-${value}`} aria-selected={tab === value} aria-controls={`product-panel-${value}`} tabIndex={tab === value ? 0 : -1} className={cn('shrink-0 border-b-2 px-3 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600', tab === value ? 'border-brand-600 font-medium text-text-primary' : 'border-transparent text-text-secondary hover:text-text-primary')} onClick={() => setTab(value)} onKeyDown={(event) => {
                const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : null
                if (next !== null) { event.preventDefault(); setTab(tabs[next][0]); document.getElementById(`product-tab-${tabs[next][0]}`)?.focus() }
              }}>{label}</button>)}
            </div>
            {tabs.map(([value]) => <div key={value} role="tabpanel" id={`product-panel-${value}`} aria-labelledby={`product-tab-${value}`} hidden={tab !== value} tabIndex={0} className="p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600">
              {value === 'overview' ? <div className="space-y-5"><div className="grid gap-5 sm:grid-cols-2"><div><h2 className="text-sm font-semibold">Specifications</h2><DetailList items={attributes.filter((item) => ['Pot size', 'Display height', 'Shape', 'Pot type'].includes(item.label))} columns /><Button type="button" variant="link" className="mt-2 h-auto p-0 text-xs" onClick={() => setTab('specifications')}>View all specifications</Button></div><div><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">Pricing & costing</h2>{canViewCosting && canEditCosting ? <Button type="button" variant="link" className="h-auto p-0 text-xs" onClick={() => setCostingOpen(true)}>Edit costing</Button> : null}</div><DetailList items={[...publishingDetails.slice(0, canEdit ? 2 : 1), ...(canViewCosting ? costingDetails : [])]} columns /><Button type="button" variant="link" className="mt-2 h-auto p-0 text-xs" onClick={() => setTab('pricing')}>View pricing and catalog</Button></div></div><h2 className="text-sm font-semibold">Descriptions</h2><DetailList items={[{ label: 'Description', value: detailValue(product.description) }, { label: 'Short description', value: detailValue(product.shortDescription) }]} /></div> : null}
              {value === 'specifications' ? <><h2 className="text-base font-semibold">Product specifications</h2><DetailList items={attributes} columns /></> : null}
              {value === 'pricing' ? <div className="space-y-5"><div><h2 className="text-base font-semibold">Catalog and pricing</h2><DetailList items={publishingDetails} columns /></div>{canViewCosting ? <div className="border-t border-border pt-5"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-semibold">Costing</h2>{canEditCosting ? <Button type="button" size="sm" variant="secondary" onClick={() => setCostingOpen(true)}>Edit costing</Button> : null}</div><DetailList items={costingDetails} columns /></div> : null}</div> : null}
              {value === 'activity' ? <><h2 className="text-base font-semibold">Inventory activity</h2><p className="mt-2 text-sm text-text-secondary">Search, filter or export the recorded stock movements below.</p><Button asChild variant="link" className="mt-2 h-auto p-0"><a href="#product-movement-history">View movement history</a></Button></> : null}
              {value === 'requests' ? <div><h2 className="text-base font-semibold">Related requests</h2><p className="mt-2 text-sm text-text-secondary">Only requests linked to recorded internal-use stock movements are shown. Pending and other requests may not appear here.</p>{movementsQuery.isError ? <p role="alert" className="mt-4 text-sm">{getErrorMessage(movementsQuery.error, { context: 'load' })}</p> : requestReferences.length ? <ul className="mt-4 space-y-2">{requestReferences.map((reference) => <li key={reference}><Link className="rounded-sm text-sm text-brand-700 underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600" to={`${requestPath}/${reference}`}>Request {reference}</Link></li>)}</ul> : <p className="mt-4 text-sm text-text-secondary">No linked requests in the recorded movements.</p>}</div> : null}
            </div>)}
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
              <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-background p-3 text-xs text-text-primary">{product[field] ? JSON.stringify(product[field], null, 2) : '--'}</pre>
            </div>
          ))}
        </div>
      </details>

      {product.imageUrl ? <Dialog open={imageOpen} onOpenChange={(open) => { setImageOpen(open); if (open) setZoom(ZOOM_MIN) }}>
        <DialogContent
          className="w-[calc(100%-2rem)] sm:max-w-3xl"
          onCloseAutoFocus={(event) => { event.preventDefault(); zoomTriggerRef.current?.focus() }}
          onKeyDown={(event) => {
            if (event.key === '+' || event.key === '=') { event.preventDefault(); setZoom((value) => Math.min(ZOOM_MAX, value + ZOOM_STEP)) }
            else if (event.key === '-') { event.preventDefault(); setZoom((value) => Math.max(ZOOM_MIN, value - ZOOM_STEP)) }
            else if (event.key === '0') { event.preventDefault(); setZoom(ZOOM_MIN) }
          }}
        >
          <DialogHeader><DialogTitle>{product.name}</DialogTitle><DialogDescription>Product image. Use the zoom controls to inspect details.</DialogDescription></DialogHeader>
          <div ref={imageScrollerRef} className="max-h-[65dvh] overflow-auto rounded-lg border border-border bg-surface p-2">
            <img src={product.imageUrl} alt={`${product.name} at ${Math.round(zoom * 100)}% zoom`} style={zoom === ZOOM_MIN ? undefined : { width: `${zoom * 100}%` }} className={cn('mx-auto block h-auto max-w-none outline outline-1 outline-black/10', zoom === ZOOM_MIN && 'max-h-[60dvh] max-w-full')} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <Button type="button" size="icon" variant="outline" className="size-9" aria-label="Zoom out" disabled={zoom <= ZOOM_MIN} onClick={() => setZoom((value) => Math.max(ZOOM_MIN, value - ZOOM_STEP))}><ZoomOut className="size-4" aria-hidden="true" /></Button>
              <span aria-live="polite" className="w-14 text-center text-sm tabular-nums text-text-secondary">{Math.round(zoom * 100)}%</span>
              <Button type="button" size="icon" variant="outline" className="size-9" aria-label="Zoom in" disabled={zoom >= ZOOM_MAX} onClick={() => setZoom((value) => Math.min(ZOOM_MAX, value + ZOOM_STEP))}><ZoomIn className="size-4" aria-hidden="true" /></Button>
            </div>
            <Button type="button" size="sm" variant="secondary" disabled={zoom === ZOOM_MIN} onClick={() => setZoom(ZOOM_MIN)}>Reset zoom</Button>
          </div>
        </DialogContent>
      </Dialog> : null}

      {showStockAdjustment ? <Dialog open={adjustOpen} onOpenChange={(open) => { if (!adjustStockMutation.isPending) { setAdjustOpen(open); if (!open) clearAdjustDraft() } }}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto motion-reduce:animate-none" onCloseAutoFocus={(event) => { event.preventDefault(); adjustTriggerRef.current?.focus() }}>
          <DialogHeader><DialogTitle>Adjust stock</DialogTitle><DialogDescription>Record an increase or decrease for {product.name}. Changes update live inventory.</DialogDescription></DialogHeader>
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void handleAdjustStock() }}>
            <div className="space-y-2"><label htmlFor="stock-delta" className="text-sm font-medium">Quantity change</label><Input id="stock-delta" type="number" step="0.001" required value={delta} onChange={(event) => { setDelta(event.target.value); setAdjustError(null) }} aria-describedby="stock-delta-help stock-adjustment-feedback" disabled={adjustStockMutation.isPending} /><p id="stock-delta-help" className="text-xs text-text-secondary">Positive to increase, negative to decrease. Up to 3 decimal places.</p></div>
            <div className="space-y-2"><label htmlFor="stock-note" className="text-sm font-medium">Adjustment note (required)</label><Input id="stock-note" required value={note} onChange={(event) => { setNote(event.target.value); setAdjustError(null) }} disabled={adjustStockMutation.isPending} /></div>
            <p className="rounded-lg bg-surface p-3 text-sm tabular-nums">New total quantity: <strong>{delta.trim() && Number.isFinite(Number(delta)) ? subtractQuantities(product.totalQuantity, -Number(delta)) : product.totalQuantity}</strong><span className="ml-2 text-text-secondary">({product.reservedQuantity} reserved)</span></p>
            <p id="stock-adjustment-feedback" aria-live="polite" className="text-sm text-text-secondary">{adjustError ?? validationError ?? 'Ready to apply adjustment.'}</p>
            <DialogFooter><Button type="button" variant="outline" disabled={adjustStockMutation.isPending} onClick={() => { clearAdjustDraft(); setAdjustOpen(false) }}>Cancel</Button><Button type="submit" disabled={adjustStockMutation.isPending || Boolean(validationError)}>{adjustStockMutation.isPending ? 'Saving…' : 'Apply adjustment'}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog> : null}

      {canEdit && editProductId ? <EditProductDialog open canEditPricing={canEditCosting} productId={editProductId} onOpenChange={(open) => { if (!open) setEditProductId(null) }} /> : null}
      {canEditCosting ? <ProductCostingDialog product={product} open={costingOpen} onOpenChange={setCostingOpen} /> : null}

      <section id="product-movement-history" className="scroll-mt-5">
        <DataTable
          persistBrowsing={false}
          title="Movement history"
          description="Stock changes and their audit trail."
          data={movements}
          getRowId={(movement) => movement.id}
          resultsLabel="movements"
          searchPlaceholder="Search movements…"
          searchValue={search}
          onSearchChange={(value) => { setSearch(value); setPageIndex(0) }}
          pageIndex={pageIndex}
          onPageChange={setPageIndex}
          sorting={sorting}
          onSortingChange={setSorting}
          filters={<Select value={movementFilter} onValueChange={(value) => { setMovementFilter(value as MovementFilter); setPageIndex(0) }}><SelectTrigger className="w-40" aria-label="Filter movements"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All movements</SelectItem><SelectItem value="in">Stock increase</SelectItem><SelectItem value="out">Stock decrease</SelectItem><SelectItem value="zero">No change</SelectItem></SelectContent></Select>}
          actions={<Button type="button" variant="outline" size="sm" onClick={exportMovements} disabled={movementsQuery.isError || movementsQuery.isLoading || movements.length === 0}><Download className="mr-2 size-4" aria-hidden="true" />Export CSV</Button>}
          columns={movementColumns}
          isLoading={movementsQuery.isLoading}
          hasError={movementsQuery.isError}
          errorDescription={getErrorMessage(movementsQuery.error, { context: 'load' })}
          emptyTitle={search || movementFilter !== 'all' ? 'No matching movements' : 'No movements yet'}
          emptyDescription={search || movementFilter !== 'all' ? 'Try another search or movement filter.' : 'Stock movement entries will appear after product transactions.'}
        />
      </section>
        </div>
      </div>
    </section>
  )
}

function DetailList({ items, columns = false }: { items: { label: string; value: string }[]; columns?: boolean }) {
  return <dl className={cn('mt-3 grid gap-x-5 gap-y-3 text-sm', columns && 'sm:grid-cols-2')}>{items.map((item) => <div key={item.label} className="min-w-0"><dt className="text-xs text-text-secondary">{item.label}</dt><dd className="mt-1 whitespace-pre-line break-words text-text-primary">{item.value}</dd></div>)}</dl>
}
