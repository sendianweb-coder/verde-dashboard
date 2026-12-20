import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import type { GlobalSearchResult } from '../types/search.ts'
import type { UserRole } from '../types/auth.ts'
import { getSearchResultHref, searchCategories } from './globalSearch.ts'

const result = (category: GlobalSearchResult['category'], id: string): GlobalSearchResult => ({
  category, id, title: 'Fern & Palm', subtitle: 'Details', status: null,
})
const roles: UserRole[] = ['ADMIN', 'SUPER_ADMIN', 'STORE_KEEPER', 'EMPLOYEE', 'ACCOUNTANT']
const workspaces = ['admin', 'admin', 'store-keeper', 'employee', 'accountant']
for (const [index, role] of roles.entries()) {
  const workspace = workspaces[index]
  assert.equal(getSearchResultHref(result('projects', 'p-1'), role), `/${workspace}/projects/p-1`)
  assert.equal(getSearchResultHref(result('requests', 'REQ-000042'), role), role === 'ACCOUNTANT' ? null : `/${workspace}/requests/REQ-000042`)
  assert.equal(getSearchResultHref(result('requests', 'internal-cuid'), role), null)
  assert.equal(getSearchResultHref(result('products', 'p-1'), role), role === 'ACCOUNTANT' ? null : role === 'EMPLOYEE'
    ? '/employee/products/p-1' : `/${workspace}/products/p-1`)
  assert.equal(getSearchResultHref(result('users', 'u-1'), role), role === 'ADMIN' || role === 'SUPER_ADMIN' ? '/admin/users/u-1' : null)
  assert.equal(getSearchResultHref(result('orders', '501'), role), role === 'ACCOUNTANT' || role === 'EMPLOYEE' ? null : `/${workspace}/orders/501`)
  assert.equal(getSearchResultHref(result('orders', 'ORD-000042'), role), role === 'EMPLOYEE' ? '/employee/orders?order=ORD-000042' : null)
  assert.equal(getSearchResultHref(result('orders', 'internal-cuid'), role), null)
  assert.equal(getSearchResultHref(result('orders', '0'), role), null)
  assert.equal(getSearchResultHref(result('products', ''), role), null)
}
assert.equal(getSearchResultHref(result('projects', '../other?x=1'), 'ADMIN'), '/admin/projects/..%2Fother%3Fx%3D1')
assert.deepEqual(searchCategories.map(({ key }) => key), ['products', 'requests', 'users', 'projects', 'orders'])

// Wiring checks complement route tests; interactive browser testing is still separate.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const ui = read('../components/layout/GlobalSearch.tsx')
assert.match(ui, /role="combobox"/)
assert.match(ui, /role="listbox"/)
assert.match(ui, /aria-activedescendant=/)
for (const key of ['ArrowDown', 'ArrowUp', 'Enter', 'Escape']) assert.ok(ui.includes(`'${key}'`))
assert.match(ui, /setTimeout\(\(\) => setDebouncedQuery\(trimmedQuery\), 300\)/)
assert.match(ui, /settled && !loading && !search.isError/)
assert.match(ui, /search\.refetch\(\)/)
assert.match(read('../components/layout/Topbar.tsx'), /key=\{`\$\{user.id\}:\$\{user.role\}`\}/)
assert.match(read('../hooks/useGlobalSearch.ts'), /\['global-search', userId, role, query\]/)
assert.match(read('../api/search.api.ts'), /signal,/)
const routes = read('../routes/index.tsx')
assert.match(routes, /path: '\/employee\/products\/:id'/, 'Employees need a product detail route like admin and store keeper')
assert.match(routes, /EmployeeProductDetailPage/, 'Employee product details must reuse a page component')
const employeeProductPage = read('../pages/employee/ProductDetailPage.tsx')
assert.match(employeeProductPage, /ProductDetailsContent/, 'Employee details must reuse the read-only product content')
const catalog = read('../pages/employee/NewRequestPage.tsx')
assert.match(catalog, /useState\(searchParam \? 'all' : draft\?\.browse\.categoryFilter/)
assert.match(catalog, /useState<ProductStockFilter>\(searchParam \? 'all'/)
assert.match(catalog, /useState\(searchParam \? 0 : draft\?\.browse\.pageIndex/)
assert.match(catalog, /if \(searchParam\) \{\s+setCategoryFilter\('all'\)\s+setStockFilter\('all'\)/)
assert.match(catalog, /if \(location.key !== appliedSearchLocation\)/, 'Selecting the same search again resets catalog filters too')
const employeeOrders = read('../pages/employee/OrdersPage.tsx')
assert.match(employeeOrders, /searchParams\.get\('order'\)/)
assert.match(employeeOrders, /orders\.filter\(\(order\) => order.id === selectedOrder\)/)
assert.match(employeeOrders, /persistBrowsing=\{!selectedOrder\}/)
console.log('Global search role-safe destinations, order identity separation, query isolation, and UI wiring passed')
