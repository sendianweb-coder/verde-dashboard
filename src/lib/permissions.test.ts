import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { buildDirtyChanges, buildDraftBody, buildInventoryGridSession, getSessionRowId } from './inventoryGrid/gridAdapter.ts'
import { assignableRoles, canAccessAccounts, hasAdminPowers, isSuperAdmin } from './roles.ts'

const read = (path: string) => readFile(new URL(path, import.meta.url), 'utf8')

// --- Role matrix -----------------------------------------------------------

assert.equal(hasAdminPowers('SUPER_ADMIN'), true)
assert.equal(hasAdminPowers('ADMIN'), true)
assert.equal(hasAdminPowers('STORE_KEEPER'), false)
assert.equal(hasAdminPowers('EMPLOYEE'), false)
assert.equal(hasAdminPowers('ACCOUNTANT'), false)

assert.equal(isSuperAdmin('SUPER_ADMIN'), true)
assert.equal(isSuperAdmin('ADMIN'), false)

// Settings are SUPER_ADMIN only; ADMIN keeps ordinary admin rights.
assert.equal(isSuperAdmin('ADMIN'), false)

// Accounts: admin/super/accountant keep access, store keepers are removed.
assert.equal(canAccessAccounts('SUPER_ADMIN'), true)
assert.equal(canAccessAccounts('ADMIN'), true)
assert.equal(canAccessAccounts('ACCOUNTANT'), true)
assert.equal(canAccessAccounts('STORE_KEEPER'), false)
assert.equal(canAccessAccounts('EMPLOYEE'), false)

assert.deepEqual(assignableRoles('SUPER_ADMIN'), ['SUPER_ADMIN', 'ADMIN', 'STORE_KEEPER', 'EMPLOYEE', 'ACCOUNTANT'])
assert.deepEqual(assignableRoles('ADMIN'), ['ADMIN', 'STORE_KEEPER', 'EMPLOYEE', 'ACCOUNTANT'])

// --- Inventory grid: store keeper cannot write prices or quantities --------

const response = {
  workbook: {
    id: 'workbook', name: 'Inventory', appVersion: 'legacy', locale: 'en-US', styles: {}, sheetOrder: ['sheet-a'],
    sheets: {
      'sheet-a': { id: 'sheet-a', name: 'Indoor', rowCount: 3, columnCount: 6, cellData: {
        0: { 0: { v: 'SKU' }, 1: { v: 'Name' }, 2: { v: 'Price' }, 3: { v: 'Sale' }, 4: { v: 'Qty' }, 5: { v: 'Updated' } },
        1: { 0: { v: 'A-1' }, 1: { v: 'Fern' }, 2: { v: 1.1 }, 3: { v: 0.9 }, 4: { v: 2.5 }, 5: { v: '2026-01-01T00:00:00.000Z' } },
      } },
    },
  },
  metadata: {
    scope: 'workbook', generatedAt: 'generation-1', sheets: [
      { sheetId: 'sheet-a', categoryId: 'cat-a', categoryName: 'Indoor', headerRowIndex: 0, firstDataRowIndex: 1, productIdColumnIndex: 0, rowIdentities: { 1: 'token-a' }, columns: [
        { key: 'sku', title: 'SKU', type: 'text', width: 120, readOnly: false, required: true, productField: 'sku', columnIndex: 0 },
        { key: 'name', title: 'Name', type: 'text', width: 180, readOnly: false, required: true, productField: 'name', columnIndex: 1 },
        { key: 'price', title: 'Price', type: 'numeric', width: 100, readOnly: false, productField: 'price', columnIndex: 2 },
        { key: 'salePrice', title: 'Sale', type: 'numeric', width: 100, readOnly: false, productField: 'salePrice', columnIndex: 3 },
        { key: 'totalQuantity', title: 'Qty', type: 'numeric', width: 100, readOnly: false, productField: 'totalQuantity', columnIndex: 4 },
        { key: 'updatedAt', title: 'Updated', type: 'calendar', width: 180, readOnly: true, columnIndex: 5 },
      ] },
    ],
  },
} as unknown as Parameters<typeof buildInventoryGridSession>[0]

const adminSession = buildInventoryGridSession(response, 'ADMIN')
const superAdminSession = buildInventoryGridSession(response, 'SUPER_ADMIN')
const keeperSession = buildInventoryGridSession(response, 'STORE_KEEPER')

const writable = (session: typeof adminSession) => [...(session.writableColumnsBySheet.get('sheet-a') ?? [])].sort()
assert.deepEqual(writable(adminSession), ['name', 'price', 'salePrice', 'sku', 'totalQuantity'])
assert.deepEqual(writable(superAdminSession), writable(adminSession))
assert.deepEqual(writable(keeperSession), ['name', 'sku'])

const keeperColumns = keeperSession.sheets[0]!.columns
for (const key of ['price', 'salePrice', 'totalQuantity']) {
  assert.equal(keeperColumns.find((column) => column.key === key)?.readOnly, true, `${key} must render read-only for STORE_KEEPER`)
}
assert.equal(adminSession.sheets[0]!.columns.find((column) => column.key === 'price')?.readOnly, false)

const keeperRowId = getSessionRowId('sheet-a', 1)
const keeperChanges = buildDirtyChanges(
  keeperSession.rows.map((row) => row.id === keeperRowId ? { ...row, price: 99, salePrice: 1, totalQuantity: 500, name: 'Fern edited' } : row),
  keeperSession,
)
assert.deepEqual(Object.keys(keeperChanges[0]?.fields ?? {}), ['name'], 'store keeper saves must not carry price or quantity fields')
assert.equal(keeperChanges[0]?.fields.name?.newValue, 'Fern edited')

const adminChanges = buildDirtyChanges(
  adminSession.rows.map((row) => row.id === keeperRowId ? { ...row, price: 99 } : row),
  adminSession,
)
assert.deepEqual(Object.keys(adminChanges[0]?.fields ?? {}), ['price'])

const draft = { id: 'draft:1', kind: 'draft' as const, sheetId: 'sheet-a', sheetName: 'Indoor', categoryId: 'cat-a', rowIndex: 2, displayRowNumber: 3, draftOrder: 1, sku: 'D-1', name: 'Draft', price: 5, salePrice: 4, totalQuantity: 3 }
const keeperDraft = buildDraftBody(draft, keeperSession.sheets[0]!.columns)
assert.ok('body' in keeperDraft)
assert.equal('price' in keeperDraft.body, false)
assert.equal('salePrice' in keeperDraft.body, false)
assert.equal('totalQuantity' in keeperDraft.body, false)
const adminDraft = buildDraftBody(draft, adminSession.sheets[0]!.columns)
assert.ok('body' in adminDraft)
assert.equal(adminDraft.body.price, 5)
assert.equal(adminDraft.body.totalQuantity, 3)

// --- Product list: cost price is ADMIN/SUPER_ADMIN only --------------------

const productsPage = await read('../pages/shared/ProductsManagementPage.tsx')
assert.match(productsPage, /const canViewCost = hasAdminPowers\(role\)/)
assert.match(productsPage, /header: 'Cost price'/)
assert.match(productsPage, /canEditPricing=\{canViewCost\}/)

// --- Product editing: store keeper edits catalogue fields, not prices ------

const storeKeeperProductDetail = await read('../pages/store-keeper/ProductDetailPage.tsx')
assert.doesNotMatch(storeKeeperProductDetail, /showStockAdjustment/, 'store keeper product page must not offer stock adjustment')
assert.doesNotMatch(storeKeeperProductDetail, /canEditCosting/, 'store keeper product page must not offer costing edits')

const productDetailPage = await read('../pages/shared/ProductDetailPage.tsx')
assert.match(productDetailPage, /const canViewCosting = hasAdminPowers\(role\)/)
assert.match(productDetailPage, /canEditPricing=\{canEditCosting\}/)
assert.doesNotMatch(productDetailPage, /useProductEditFields/, 'prices must initialize from the product response, not the edit-fields endpoint')

const editProductDialog = await read('../components/admin/products/EditProductDialog.tsx')
assert.match(editProductDialog, /canEditPricing = true/)
assert.match(editProductDialog, /canEditPricing \?/)
assert.doesNotMatch(editProductDialog, /editFieldsQuery/)

const createProductDialog = await read('../components/admin/products/CreateProductDialog.tsx')
assert.match(createProductDialog, /canEditPricing = true/)
assert.match(createProductDialog, /\.\.\.\(canEditPricing/)
assert.match(createProductDialog, /costPrice: values\.costPrice,/)
assert.equal((createProductDialog.match(/costPrice: values\.costPrice,/g) ?? []).length, 1, 'cost price is sent only by pricing-capable editors')
assert.equal((createProductDialog.match(/regularPrice: values\.regularPrice,/g) ?? []).length, 1, 'regular price is sent only by pricing-capable editors')

const gridPage = await read('../pages/shared/InventoryGridPage.tsx')
assert.match(gridPage, /buildInventoryGridSession\(source, roleRef\.current\)/)

// --- Request unit price visibility (all request roles, no costs) -----------

const requestCatalog = await read('../components/shared/RequestCatalog.tsx')
assert.match(requestCatalog, /ProductUnitPrice price=\{product\.price\}/)
assert.match(requestCatalog, /ProductUnitPrice price=\{product\?\.price\}/)
assert.doesNotMatch(requestCatalog, /salePrice/)
assert.doesNotMatch(requestCatalog, /costPrice/)

for (const page of ['../pages/shared/RequestDetailPage.tsx', '../pages/employee/RequestDetailPage.tsx']) {
  const source = await read(page)
  assert.match(source, /ProductUnitPrice price=\{item\.product\.price\}/, `${page} must show the item unit price`)
  assert.doesNotMatch(source, /salePrice/)
  assert.doesNotMatch(source, /costPrice/, `${page} must not request cost data`)
}

const productDetailsDialog = await read('../components/shared/ProductDetailsDialog.tsx')
assert.match(productDetailsDialog, /ProductUnitPrice price=\{product\.price\}/)
assert.doesNotMatch(productDetailsDialog, /salePrice/)
assert.doesNotMatch(productDetailsDialog, /costPrice/)

// --- Settings and accounts route gates -------------------------------------

const routes = await read('../routes/index.tsx')
assert.match(routes, /element: <ProtectedRoute allowRoles=\{\['SUPER_ADMIN'\]\} \/>[\s\S]{0,500}\/admin\/settings/, 'settings routes must sit behind a SUPER_ADMIN guard')
assert.match(routes, /element: <ProtectedRoute allowRoles=\{\['ADMIN', 'ACCOUNTANT'\]\} \/>/, 'accounts routes must drop STORE_KEEPER')

const topbar = await read('../components/layout/Topbar.tsx')
assert.match(topbar, /isSuperAdmin\(user\?\.role\)/)

const accountsAccess = await read('../pages/accounts/useAccountsAccess.ts')
assert.doesNotMatch(accountsAccess, /STORE_KEEPER/)

const constants = await read('./constants.ts')
const navBlock = (role: string) => {
  const match = constants.match(new RegExp(`${role}: \\[([\\s\\S]*?)\\n  \\],`))
  assert.ok(match, `missing ${role} navigation block`)
  return match[1]!
}
assert.match(navBlock('STORE_KEEPER'), /\/store-keeper\/inventory/)
assert.doesNotMatch(navBlock('STORE_KEEPER'), /\/accounts/)
assert.match(navBlock('ADMIN'), /\/accounts/)
assert.match(navBlock('SUPER_ADMIN'), /\/accounts/)

console.log('Permission matrix, cost/unit-price visibility, settings and accounts gates verified')
