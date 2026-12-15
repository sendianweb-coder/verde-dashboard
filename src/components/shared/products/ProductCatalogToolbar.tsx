import { useState } from 'react'
import { Filter, Search, X } from 'lucide-react'

import type { ProductCatalogFacets } from '@/api/products.api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { validateCatalogFilters } from '@/lib/productCatalog'
import type { ProductsListState, ProductStockFilter } from '@/lib/productsListState'

const stockLabels: Record<ProductStockFilter, string> = { all: 'All products', healthy: 'Healthy stock', low: 'Low stock', critical: 'Critical stock', outofstock: 'Out of stock', instock: 'In stock (catalog)' }
const stockButtons = ['all', 'healthy', 'low', 'critical', 'outofstock'] as const
const stockButtonColors = {
  all: 'border-border bg-surface text-text-primary hover:bg-background',
  healthy: 'border-completed-text/25 bg-completed-bg text-completed-text hover:bg-completed-bg',
  low: 'border-pending-text/25 bg-pending-bg text-pending-text hover:bg-pending-bg',
  critical: 'border-orange-200 bg-orange-50 text-orange-800 hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950 dark:text-orange-200 dark:hover:bg-orange-900',
  outofstock: 'border-rejected-text/25 bg-rejected-bg text-rejected-text hover:bg-rejected-bg',
}
const selectClass = 'h-9 min-w-0 rounded-md border border-border bg-background px-2 text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-ring'

interface Props {
  state: ProductsListState
  categories: Array<{ id: string; name: string }>
  facets?: ProductCatalogFacets
  total?: number
  busy: boolean
  syncDescription?: string
  categoriesError: boolean
  retryCategories: () => void
  update: (updates: Partial<ProductsListState>) => void
  clear: () => void
}

export function ProductCatalogToolbar({ state, categories, facets, total, busy, syncDescription, categoriesError, retryCategories, update, clear }: Props) {
  const [advanced, setAdvanced] = useState(false)
  const [error, setError] = useState('')
  const change = (updates: Partial<ProductsListState>) => update({ ...updates, pageIndex: 0 })
  const chips: Array<{ label: string; remove: Partial<ProductsListState> }> = []
  if (state.search) chips.push({ label: `Search: ${state.search}`, remove: { search: '' } })
  if (state.category !== 'all') chips.push({ label: categories.find((category) => category.id === state.category)?.name ?? 'Selected category', remove: { category: 'all' } })
  if (state.stock !== 'all') chips.push({ label: stockLabels[state.stock], remove: { stock: 'all' } })
  for (const [key, label] of [['minPrice', 'Min. price QAR'], ['maxPrice', 'Max. price QAR'], ['minAvailable', 'Min. available']] as const) {
    if (state[key] !== undefined) chips.push({ label: `${label}: ${state[key]}`, remove: { [key]: undefined } })
  }
  if (state.reservedOnly) chips.push({ label: 'Reserved stock', remove: { reservedOnly: false } })
  for (const key of ['featured', 'published'] as const) {
    if (state[key] !== 'all') chips.push({ label: `${key === 'featured' ? 'Featured' : 'Published'}: ${state[key] === 'true' ? 'Yes' : 'No'}`, remove: { [key]: 'all' } })
  }
  const sort = state.sorting.map(({ id, desc }) => `${id}:${desc ? 'desc' : 'asc'}`).join(',')
  const knownSort = ['', 'name:asc', 'availableQuantity:asc', 'price:asc', 'price:desc'].includes(sort)
  const advancedKey = JSON.stringify([state.category, state.minPrice, state.maxPrice, state.minAvailable, state.reservedOnly, state.featured, state.published])
  const count = (value: number | undefined) => value === undefined || busy ? '—' : value.toLocaleString()

  return (
    <div className="min-w-0 space-y-3 border-b border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-text-primary">{state.category === 'all' ? 'All products' : categories.find((category) => category.id === state.category)?.name ?? 'Products'}</h2>
          {syncDescription ? <p className="mt-0.5 text-xs text-text-muted">{syncDescription}</p> : null}
        </div>
        <span className="text-xs text-text-muted">Prices in QAR</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-[1_1_240px]">
          <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-text-muted" />
          <Input type="search" aria-label="Search products by name or SKU" placeholder="Search product name or SKU…" value={state.search} onChange={(event) => change({ search: event.target.value })} className="h-9 bg-surface pl-8" />
        </div>
        <Button variant="outline" size="sm" aria-expanded={advanced} aria-controls="product-advanced-filters" onClick={() => setAdvanced(!advanced)}><Filter className="size-4" />More filters</Button>
        <label className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-text-secondary">Sort
          <select aria-label="Sort products" className={selectClass} value={sort} onChange={(event) => {
            const [id, direction] = event.target.value.split(':')
            change({ sorting: id ? [{ id, desc: direction === 'desc' }] : [] })
          }}>
            <option value="">Original order</option><option value="name:asc">Name A–Z</option><option value="availableQuantity:asc">Lowest available stock</option><option value="price:asc">Price: low to high</option><option value="price:desc">Price: high to low</option>
            {!knownSort ? <option value={sort}>Custom column order</option> : null}
          </select>
        </label>
      </div>
      <div role="group" aria-label="Stock health" className="flex flex-wrap gap-2">
        {stockButtons.map((stock) => (
          <Button key={stock} size="sm" variant="outline" className={`rounded-full shadow-none aria-pressed:font-semibold aria-pressed:ring-1 aria-pressed:ring-current ${stockButtonColors[stock]}`} aria-pressed={state.stock === stock} onClick={() => change({ stock })}>
            {stock !== 'all' ? <span aria-hidden="true" className="size-1.5 rounded-full bg-current" /> : null}
            {stockLabels[stock]}
            <span className="rounded-full bg-background/60 px-1.5 text-xs tabular-nums text-current">{count(stock === 'all' ? facets?.stockTotal : facets?.stock[stock])}</span>
          </Button>
        ))}
      </div>
      {advanced ? <form key={advancedKey} id="product-advanced-filters" className="space-y-3 rounded-lg border border-border bg-surface p-3" onSubmit={(event) => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        const minPrice = String(data.get('minPrice') ?? '')
        const maxPrice = String(data.get('maxPrice') ?? '')
        const minAvailable = String(data.get('minAvailable') ?? '')
        const validationError = validateCatalogFilters({ minPrice, maxPrice, minAvailable })
        if (validationError) { setError(validationError); return }
        setError('')
        change({ category: String(data.get('category') ?? 'all'), minPrice: minPrice || undefined, maxPrice: maxPrice || undefined, minAvailable: minAvailable || undefined, reservedOnly: data.get('reservedOnly') === 'on', featured: data.get('featured') as ProductsListState['featured'], published: data.get('published') as ProductsListState['published'] })
      }}>
        <div className="grid gap-3 sm:grid-cols-3">
          {([['minPrice', 'Min. price (QAR)', '0.01', '9999999999.99'], ['maxPrice', 'Max. price (QAR)', '0.01', '9999999999.99'], ['minAvailable', 'Min. available quantity', '0.001', '2147483647']] as const).map(([name, label, step, max]) => <label key={name} className="space-y-1 text-xs text-text-secondary">{label}<Input name={name} type="number" min="0" max={max} step={step} defaultValue={state[name] ?? ''} placeholder="Any" /></label>)}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex min-w-0 items-center gap-2 text-xs text-text-secondary">Category
            <select name="category" aria-label="Category" className={`${selectClass} max-w-64`} defaultValue={state.category}>
              <option value="all">All categories</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <label className="flex min-h-8 items-center gap-2 text-sm"><input type="checkbox" name="reservedOnly" defaultChecked={state.reservedOnly} className="accent-brand-600" />Only products with reserved stock</label>
          {(['featured', 'published'] as const).map((key) => <label key={key} className="flex items-center gap-2 text-xs text-text-secondary">{key === 'featured' ? 'Featured' : 'Published'}<select name={key} className={selectClass} defaultValue={state[key]}><option value="all">All</option><option value="true">Yes</option><option value="false">No</option></select></label>)}
        </div>
        {categoriesError ? <p role="alert" className="text-sm text-error">Unable to load categories. <Button type="button" variant="link" size="sm" onClick={retryCategories}>Retry categories</Button></p> : null}
        {error ? <p role="alert" className="text-sm text-error">{error}</p> : null}
        <div className="flex flex-wrap items-center justify-between gap-2"><Button type="reset" variant="ghost" size="sm" onClick={() => { setError(''); change({ category: 'all', minPrice: undefined, maxPrice: undefined, minAvailable: undefined, reservedOnly: false, featured: 'all', published: 'all' }) }}>Reset advanced filters</Button><Button type="submit" size="sm">Apply filters</Button></div>
      </form> : null}
      {chips.length ? <div className="flex flex-wrap items-center gap-1.5" aria-label="Active filters">{chips.map((chip) => <Button key={chip.label} variant="secondary" size="sm" className="h-auto min-h-7 max-w-full whitespace-normal text-xs" aria-label={`Remove filter ${chip.label}`} onClick={() => change(chip.remove)}><span className="break-words">{chip.label}</span><X aria-hidden="true" className="size-3 shrink-0" /></Button>)}<Button variant="ghost" size="sm" onClick={clear}>Clear all</Button></div> : null}
      <p role="status" aria-live="polite" className="text-xs text-text-secondary">{busy ? 'Updating products…' : total === undefined ? 'Product results unavailable' : <><strong className="font-semibold tabular-nums text-text-primary">{total.toLocaleString()}</strong> {total === 1 ? 'product' : 'products'} found</>}</p>
    </div>
  )
}
