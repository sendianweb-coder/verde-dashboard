import type { ColumnDef } from '@tanstack/react-table'
import { Eye, FileSpreadsheet, Filter, MoreHorizontal, Package, Pencil, Power, RefreshCw } from 'lucide-react'
import { useLayoutEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'

import { PageHeader } from '@/components/layout/PageHeader'
import { CreateProductDialog } from '@/components/admin/products/CreateProductDialog'
import { EditProductDialog } from '@/components/admin/products/EditProductDialog'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { DataTable } from '@/components/shared/DataTable'
import { StockIndicator } from '@/components/shared/StockIndicator'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useCategories } from '@/hooks/useCategories'
import {
  useDeactivateProduct,
  usePaginatedProducts,
  useSyncWooCommerceProducts,
  useWooCommerceSyncStatus,
} from '@/hooks/useProducts'
import { getErrorMessage } from '@/lib/errors'
import {
  clearProductsListScroll,
  parseProductsListState,
  saveProductsListScroll,
  serializeProductsListState,
  takeProductsListScroll,
  type ProductBooleanFilter,
  type ProductStockFilter,
  type ProductsListState,
} from '@/lib/productsListState'
import { hasAdminPowers } from '@/lib/roles'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import type { Product } from '@/types/product'

type BooleanFilter = ProductBooleanFilter

function getProductsScrollStorage(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

const stockFilterLabels: Record<ProductStockFilter, string> = {
  all: 'Stock Status',
  instock: 'In stock',
  outofstock: 'Out of stock',
}

const booleanFilterLabels: Record<BooleanFilter, string> = {
  all: 'All',
  true: 'Yes',
  false: 'No',
}

function ProductImage({ product }: { product: Product }) {
  return product.imageUrl ? (
    <img
      src={product.imageUrl}
      alt={product.name}
      className="size-9 rounded-lg border border-border bg-surface object-cover"
      loading="lazy"
    />
  ) : (
    <div className="flex size-9 items-center justify-center rounded-lg border border-border bg-surface text-text-muted">
      <Package className="size-4" />
    </div>
  )
}

function ProductCategoryBadge({ categoryName }: { categoryName: string | null }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-md px-2 py-0.5 text-xs font-medium',
        categoryName ? 'bg-surface text-text-secondary' : 'border border-border bg-background text-text-muted',
      )}
    >
      {categoryName ?? 'Uncategorized'}
    </span>
  )
}

function formatPrice(value: string | number | null | undefined) {
  if (value === null || value === undefined) {
    return 'QAR 0.00'
  }
  const price = Number(value)

  if (Number.isNaN(price)) {
    return 'QAR 0.00'
  }

  return `QAR ${price.toFixed(2)}`
}

function formatSyncDate(value: string | null | undefined) {
  if (!value) {
    return 'Never synced'
  }

  return new Date(value).toLocaleString()
}

function getSyncSummary({
  processed,
  created,
  updated,
  skipped,
  failed,
}: {
  processed: number
  created: number
  updated: number
  skipped: number
  failed: number
}) {
  return `Processed ${processed} products: ${created} created, ${updated} updated, ${skipped} skipped, ${failed} failed.`
}

interface ProductsManagementPageProps {
  routePrefix: 'admin' | 'store-keeper'
}

export function ProductsManagementPage({ routePrefix }: ProductsManagementPageProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const navigationType = useNavigationType()
  const [searchParams, setSearchParams] = useSearchParams()
  const listPath = routePrefix === 'admin' ? '/admin/products' : '/store-keeper/inventory'
  const productPath = routePrefix === 'admin' ? '/admin/products' : '/store-keeper/products'
  const inventoryGridPath = routePrefix === 'admin' ? '/admin/inventory-grid' : '/store-keeper/inventory-grid'
  const isAdmin = routePrefix === 'admin'
  const listState = useMemo(() => parseProductsListState(searchParams), [searchParams])
  const query = serializeProductsListState(listState)
  const returnTo = query ? `${listPath}?${query}` : listPath
  const role = useAuthStore((state) => state.user?.role)
  // Cost data is ADMIN/SUPER_ADMIN only; everyone else still sees the catalogue price.
  const canViewCost = hasAdminPowers(role)
  const [productPendingDeactivation, setProductPendingDeactivation] = useState<Product | null>(null)
  const [productToEdit, setProductToEdit] = useState<string | null>(null)
  const updateListState = (updates: Partial<ProductsListState>) => {
    setSearchParams((current) => serializeProductsListState({ ...parseProductsListState(current), ...updates }), { replace: true })
  }
  const productParams = useMemo(
    () => ({
      categoryId: listState.category === 'all' ? undefined : listState.category,
      featured: listState.featured === 'all' ? undefined : listState.featured,
      published: listState.published === 'all' ? undefined : listState.published,
      stockStatus: listState.stock === 'all' ? undefined : listState.stock,
      search: listState.search.trim() || undefined,
      limit: listState.pageSize,
      offset: listState.pageIndex * listState.pageSize,
    }),
    [listState],
  )
  const productsQuery = usePaginatedProducts(productParams)
  const categoriesQuery = useCategories()
  const deactivateProductMutation = useDeactivateProduct()
  const syncStatusQuery = useWooCommerceSyncStatus()
  const syncWooCommerceMutation = useSyncWooCommerceProducts()
  const locationState = location.state && typeof location.state === 'object'
    ? location.state as { restoreProductsScroll?: unknown }
    : null

  useLayoutEffect(() => {
    const restoreScroll = navigationType === 'POP' || locationState?.restoreProductsScroll === true
    const storage = getProductsScrollStorage()
    if (!restoreScroll) {
      if (navigationType === 'PUSH') clearProductsListScroll(storage, returnTo)
      return
    }
    if (productsQuery.isLoading) return

    const position = takeProductsListScroll(storage, returnTo)
    if (position !== null) window.scrollTo(0, position)
  }, [location.key, locationState?.restoreProductsScroll, navigationType, productsQuery.isLoading, returnTo])

  const categories = useMemo(() => {
    return (categoriesQuery.data ?? [])
      .map((category) => ({ id: category.id, name: category.name }))
      .sort((firstCategory, secondCategory) => firstCategory.name.localeCompare(secondCategory.name))
  }, [categoriesQuery.data])

  const products = productsQuery.data?.data ?? []
  const totalProducts = productsQuery.data?.pagination.total ?? 0
  const pageCount = Math.max(1, Math.ceil(totalProducts / listState.pageSize))
  const hasActiveFilters = listState.category !== 'all' || listState.stock !== 'all' || listState.featured !== 'all' || listState.published !== 'all'
  const syncStatus = syncStatusQuery.data
  const isSyncActionDisabled = syncStatusQuery.isLoading || syncWooCommerceMutation.isPending
  const syncDescription = syncStatus?.lastErrorMessage
    ? `Last synced: ${formatSyncDate(syncStatus.lastSuccessfulRunAt)}. Last error: ${syncStatus.lastErrorMessage}`
    : `Last synced: ${formatSyncDate(syncStatus?.lastSuccessfulRunAt)}`

  const clearFilters = () => updateListState({ category: 'all', stock: 'all', featured: 'all', published: 'all', pageIndex: 0 })

  const handleSyncWooCommerce = async () => {
    try {
      const response = await syncWooCommerceMutation.mutateAsync(
        syncStatus?.lastSuccessfulRunAt ? { modifiedAfter: syncStatus.lastSuccessfulRunAt } : undefined,
      )
      toast.success(getSyncSummary(response))
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'update' }))
    }
  }

  const columns = useMemo<Array<ColumnDef<Product>>>(
    () => [
      {
        accessorKey: 'name',
        header: 'Product',
        cell: ({ row }) => {
          const product = row.original

          return (
            <div className="flex items-center gap-2.5">
              <ProductImage product={product} />
              <div className="min-w-0">
                <p className="truncate font-medium text-text-primary">{product.name}</p>
                <p className="text-xs tabular-nums text-text-muted">SKU {product.sku}</p>
              </div>
            </div>
          )
        },
      },
      {
        accessorKey: 'category.name',
        header: 'Category',
        cell: ({ row }) => <ProductCategoryBadge categoryName={row.original.category?.name ?? null} />,
      },
      {
        accessorKey: 'totalQuantity',
        header: 'Stock',
        cell: ({ row }) => {
          const product = row.original

          return (
            <div className="space-y-0.5 text-sm tabular-nums">
              <p className="font-medium text-text-primary">{product.availableQuantity} available</p>
              <p className="text-xs text-text-secondary">
                {product.totalQuantity} total &middot; {product.reservedQuantity} reserved
              </p>
            </div>
          )
        },
      },
      {
        id: 'available',
        header: 'Status',
        cell: ({ row }) => (
          <StockIndicator availableQuantity={row.original.availableQuantity} totalQuantity={row.original.totalQuantity} />
        ),
      },
      {
        accessorKey: 'price',
        header: 'Price',
        cell: ({ row }) => <span className="text-sm tabular-nums text-text-secondary">{formatPrice(row.original.regularPrice)}</span>,
      },
      ...(canViewCost
        ? [
            {
              id: 'costPrice',
              header: 'Cost price',
              cell: ({ row }: { row: { original: Product } }) => (
                <span className="text-sm tabular-nums text-text-secondary">{formatPrice(row.original.costPrice)}</span>
              ),
            } satisfies ColumnDef<Product>,
          ]
        : []),
      {
        id: 'actions',
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            <Button asChild type="button" variant="outline" size="sm" className="h-8">
              <Link
                to={`${productPath}/${row.original.id}`}
                state={{ returnTo, fromProductsList: true }}
                onClick={() => saveProductsListScroll(getProductsScrollStorage(), returnTo, window.scrollY)}
              >
                <Eye className="size-4" />
                View
              </Link>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Open product actions">
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuLabel>Actions</DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => setProductToEdit(row.original.id)}>
                  <Pencil className="size-4" />
                  Edit product
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={!row.original.isActive}
                  className="text-error focus:text-error"
                  onSelect={() => setProductPendingDeactivation(row.original)}
                >
                  <Power className="size-4" />
                  Deactivate
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
      },
    ],
    [canViewCost, productPath, returnTo],
  )

  return (
    <section className="space-y-6">
      <PageHeader
        title={isAdmin ? 'Product Management' : 'Inventory'}
        subtitle={isAdmin ? 'Monitor and maintain product inventory' : 'Monitor product inventory and stock health'} 
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline">
              <Link to={inventoryGridPath}>
                <FileSpreadsheet className="size-4" />
                Inventory Excel
              </Link>
            </Button>
            {canViewCost ? <Button
              type="button"
              variant="secondary"
              disabled={isSyncActionDisabled}
              onClick={handleSyncWooCommerce}
            >
              <RefreshCw className={cn('size-4', syncWooCommerceMutation.isPending && 'animate-spin')} />
              {syncWooCommerceMutation.isPending ? 'Syncing...' : 'Sync WooCommerce'}
            </Button> : null}
            <CreateProductDialog canEditPricing={canViewCost} onCreate={() => productsQuery.refetch()}>
              <Button type="button">Create Product</Button>
            </CreateProductDialog>
          </div>
        } 
      />

      <DataTable
        data={products}
        columns={columns}
        title="Products"
        description={`Browse inventory, stock health, categories, and pricing. ${syncDescription}.`}
        resultsLabel="products"
        searchPlaceholder="Search products..."
        searchValue={listState.search}
        onSearchChange={(value) => updateListState({ search: value, pageIndex: 0 })}
        manualPagination
        pageIndex={listState.pageIndex}
        pageSize={listState.pageSize}
        pageCount={pageCount}
        totalResults={totalProducts}
        onPageChange={(pageIndex) => updateListState({ pageIndex })}
        onPageSizeChange={(pageSize) => updateListState({ pageSize, pageIndex: 0 })}
        sorting={listState.sorting}
        onSortingChange={(updater) => updateListState({ sorting: typeof updater === 'function' ? updater(listState.sorting) : updater })}
        getRowId={(product) => product.id}
        onRowClick={(product) => {
          saveProductsListScroll(getProductsScrollStorage(), returnTo, window.scrollY)
          navigate(`${productPath}/${product.id}`, { state: { returnTo, fromProductsList: true } })
        }}
        filters={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="secondary" size="sm" className="relative h-9">
                <Filter className="size-4" />
                Filter
                {hasActiveFilters ? <span className="absolute -right-1 -top-1 size-2 rounded-full bg-brand-600" /> : null}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>Category</DropdownMenuLabel>
              <DropdownMenuCheckboxItem
                checked={listState.category === 'all'}
                onCheckedChange={() => updateListState({ category: 'all', pageIndex: 0 })}
              >
                All categories
              </DropdownMenuCheckboxItem>
              {categories.map((category) => (
                <DropdownMenuCheckboxItem
                  key={category.id}
                  checked={listState.category === category.id}
                  onCheckedChange={() => updateListState({ category: category.id, pageIndex: 0 })}
                >
                  {category.name}
                </DropdownMenuCheckboxItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Stock</DropdownMenuLabel>
              {(Object.keys(stockFilterLabels) as ProductStockFilter[]).map((filter) => (
                <DropdownMenuCheckboxItem
                  key={filter}
                  checked={listState.stock === filter}
                  onCheckedChange={() => updateListState({ stock: filter, pageIndex: 0 })}
                >
                  {stockFilterLabels[filter]}
                </DropdownMenuCheckboxItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Featured</DropdownMenuLabel>
              {(Object.keys(booleanFilterLabels) as BooleanFilter[]).map((filter) => (
                <DropdownMenuCheckboxItem
                  key={filter}
                  checked={listState.featured === filter}
                  onCheckedChange={() => updateListState({ featured: filter, pageIndex: 0 })}
                >
                  {booleanFilterLabels[filter]}
                </DropdownMenuCheckboxItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Published</DropdownMenuLabel>
              {(Object.keys(booleanFilterLabels) as BooleanFilter[]).map((filter) => (
                <DropdownMenuCheckboxItem
                  key={filter}
                  checked={listState.published === filter}
                  onCheckedChange={() => updateListState({ published: filter, pageIndex: 0 })}
                >
                  {booleanFilterLabels[filter]}
                </DropdownMenuCheckboxItem>
              ))}
              {hasActiveFilters ? (
                <>
                  <DropdownMenuSeparator />
                  <Button type="button" variant="ghost" size="sm" className="w-full justify-start" onClick={clearFilters}>
                    Clear filters
                  </Button>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        }
        isLoading={productsQuery.isLoading}
        hasError={productsQuery.isError}
        errorTitle="Unable to load products"
        errorDescription={getErrorMessage(productsQuery.error, { context: 'load' })}
        emptyTitle="No products found"
        emptyDescription="Create products to manage them from this page."
      />

      {productToEdit ? (
        <EditProductDialog open canEditPricing={canViewCost} productId={productToEdit} onOpenChange={(open) => { if (!open) setProductToEdit(null) }} />
      ) : null}

      <ConfirmDialog
        open={Boolean(productPendingDeactivation)}
        onOpenChange={(open) => {
          if (!open) {
            setProductPendingDeactivation(null)
          }
        }}
        title="Deactivate product"
        description={`Are you sure you want to deactivate ${productPendingDeactivation?.name ?? 'this product'}?`}
        confirmLabel="Deactivate"
        variant="destructive"
        isLoading={deactivateProductMutation.isPending}
        onConfirm={async () => {
          if (!productPendingDeactivation) {
            return
          }

          try {
            await deactivateProductMutation.mutateAsync(productPendingDeactivation.id)
            toast.success('Product deactivated')
          } catch (error) {
            toast.error(getErrorMessage(error, { context: 'update' }))
            throw error
          }
        }}
      />
    </section>
  )
}
