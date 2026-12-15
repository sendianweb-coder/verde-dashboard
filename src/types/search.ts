export type GlobalSearchCategory = 'products' | 'requests' | 'users' | 'projects' | 'orders'

export interface GlobalSearchResult {
  category: GlobalSearchCategory
  id: string
  title: string
  subtitle: string
  status: string | null
}
