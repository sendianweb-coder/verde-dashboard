import type { RequestTrayProduct } from '@/components/shared/RequestCatalog'
import type { ProductStockFilter } from './requestCatalog.ts'
import { stockFilterLabels } from './requestCatalog.ts'
import type { CreateRequestFormValues } from '@/lib/validators'

export type EmployeeRequestDraft = {
  form: CreateRequestFormValues
  selectedProject: { id: string; name: string } | null
  selectedProducts: RequestTrayProduct[]
  browse: { search: string; categoryFilter: string; stockFilter: ProductStockFilter; pageIndex: number }
  newProject: { name: string; description: string; open: boolean }
}

const stockFilters = Object.keys(stockFilterLabels) as ProductStockFilter[]

export function validateEmployeeRequestDraft(value: unknown): EmployeeRequestDraft | null {
  if (!value || typeof value !== 'object') return null
  const draft = value as Partial<EmployeeRequestDraft>
  if (!draft.form || typeof draft.form.projectId !== 'string' || typeof draft.form.notes !== 'string' || !Array.isArray(draft.form.items)) return null
  if (!draft.browse || typeof draft.browse.search !== 'string' || typeof draft.browse.categoryFilter !== 'string' || !stockFilters.includes(draft.browse.stockFilter) || !Number.isSafeInteger(draft.browse.pageIndex) || draft.browse.pageIndex < 0) return null
  if (!Array.isArray(draft.selectedProducts) || draft.selectedProducts.some((product) => !product || typeof product !== 'object' || typeof product.id !== 'string')) return null
  if (!draft.newProject || typeof draft.newProject.name !== 'string' || typeof draft.newProject.description !== 'string' || typeof draft.newProject.open !== 'boolean') return null
  return draft as EmployeeRequestDraft
}
