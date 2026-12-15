import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFile(resolve(root, path), 'utf8')

const pages = [
  'pages/accounts/AccountsOverviewPage.tsx',
  'pages/accounts/ChartOfAccountsPage.tsx',
  'pages/accounts/GeneralLedgerPage.tsx',
  'pages/accounts/InvoiceDetailPage.tsx',
  'pages/accounts/InvoicesPage.tsx',
  'pages/accounts/JournalPage.tsx',
  'pages/accounts/PaymentsPage.tsx',
  'pages/accounts/ReportsPage.tsx',
  'pages/admin/DashboardPage.tsx',
  'pages/admin/NewRequestPage.tsx',
  'pages/admin/RequestsPage.tsx',
  'pages/admin/UsersPage.tsx',
  'pages/admin/settings/SettingsHistoryPage.tsx',
  'pages/admin/settings/SettingsPage.tsx',
  'pages/employee/NewRequestPage.tsx',
  'pages/employee/RequestDetailPage.tsx',
  'pages/employee/RequestsPage.tsx',
  'pages/shared/InventoryGridPage.tsx',
  'pages/shared/ProductDetailPage.tsx',
  'pages/shared/ProjectDetailPage.tsx',
  'pages/shared/ProjectsManagementPage.tsx',
  'pages/shared/RequestDetailPage.tsx',
  'pages/shared/WebsiteOrdersPage.tsx',
  'pages/store-keeper/RequestsPage.tsx',
]

for (const path of pages) {
  const source = await read(path)
  assert.equal(/usePageSessionState/.test(source), true, `${path} should use actor/role/route-scoped session state`)
}

const hook = await read('hooks/usePageSessionState.ts')
assert.match(hook, /actorId, role, route: pathname, entity/)

const storage = await read('lib/pageSessionState.ts')
assert.match(storage, /sessionStorage/)
assert.match(storage, /password\|passwd\|passcode\|secret\|token\|credential\|authorization\|proof/)
assert.match(storage, /blob:\|data:/)

const table = await read('components/shared/DataTable.tsx')
assert.match(table, /usePageSessionState\(tableStateKey/)
assert.match(table, /const \[rowSelection, setRowSelection\] = useState/)

const productList = await read('pages/shared/ProductsManagementPage.tsx')
assert.equal(/persistBrowsing=\{false\}/.test(productList), true, 'URL-backed product list state must win over tab state')
const productCreate = await read('components/admin/products/CreateProductDialog.tsx')
assert.equal(/usePageSessionState/.test(productCreate), true)
assert.equal(/'imageUrl' \| 'images' \| 'substituteProductIds'/.test(productCreate), true, 'image files and selected substitutes are not part of a retained product draft')
const productCosting = await read('components/admin/products/ProductCostingDialog.tsx')
assert.equal(/usePageSessionState/.test(productCosting), true)
assert.equal(/values\.expectedUpdatedAt !== product\.updatedAt/.test(productCosting), true, 'stale costing drafts must not be saved against a new baseline')
const productEdit = await read('components/admin/products/EditProductDialog.tsx')
assert.equal(/product-edit-draft:\$\{productId\}/.test(productEdit), true)
assert.equal(/defaults\.expectedUpdatedAt !== currentUpdatedAt/.test(productEdit), true, 'stale product drafts must not be saved against a new baseline')
assert.equal(/Pick<ProductImageDraft, 'id' \| 'url' \| 'name'>/.test(productEdit), true, 'selected image files and object URLs are not part of the retained product draft')

const shell = await read('components/layout/AppShell.tsx')
assert.match(shell, /<PageScrollRestoration \/>/)
const scrollRestoration = await read('components/layout/PageScrollRestoration.tsx')
assert.match(scrollRestoration, /Date\.now\(\) \+ 10_000/)
assert.match(scrollRestoration, /addEventListener\('wheel', cancelRestore/)
const activityToolbar = await read('components/admin/users/ActivityToolbar.tsx')
assert.match(activityToolbar, /user-activity-search-draft/)
const websiteOrders = await read('pages/shared/WebsiteOrdersPage.tsx')
assert.match(websiteOrders, /website-order-search/)
assert.match(websiteOrders, /website-order-page-size/)
const projectManagement = await read('pages/shared/ProjectsManagementPage.tsx')
assert.match(projectManagement, /latestProject\.updatedAt !== editDraft\.expectedUpdatedAt/)

const inventory = await read('pages/shared/InventoryGridPage.tsx')
assert.match(inventory, /serializeInventoryGridDraft/)
assert.match(inventory, /Review retained work based on unavailable or changed inventory before saving/)

const returnDialog = await read('components/shared/RequestReturnDialog.tsx')
assert.match(returnDialog, /const \[note, setNote, clearNote\] = usePageSessionState/)
assert.match(returnDialog, /usePageSessionState<RequestReturnDraft>/)
assert.match(returnDialog, /hasRequestReturnBaselineConflict\(quantityDraft, request\)/)
const requestItemsEditor = await read('components/shared/RequestItemsEditor.tsx')
assert.match(requestItemsEditor, /usePageSessionState<RequestItemsEditDraft>/)
assert.match(requestItemsEditor, /hasRequestItemsBaselineConflict\(draft\.baseline, request\)/)
assert.match(requestItemsEditor, /const refreshedProducts = await productsQuery\.refetch\(\)/)
const staffRequestDetail = await read('pages/shared/RequestDetailPage.tsx')
assert.match(staffRequestDetail, /usePageSessionState<RequestItemDecisionDraft>/)
assert.match(staffRequestDetail, /hasRequestItemsBaselineConflict\(approvalDraft\.baseline, refreshed\.data\)/)
assert.equal((staffRequestDetail.match(/<RequestItemsEditor/g) ?? []).length, 1, 'request item editor has a single draft owner')
assert.equal((staffRequestDetail.match(/<RequestReturnDialog/g) ?? []).length, 1, 'return draft has a single owner across request statuses')

console.log('page session wiring checks passed')
