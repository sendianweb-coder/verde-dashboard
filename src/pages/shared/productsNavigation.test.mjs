import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const productsPage = await readFile(new URL('./ProductsManagementPage.tsx', import.meta.url), 'utf8')
const productDetailPage = await readFile(new URL('./ProductDetailPage.tsx', import.meta.url), 'utf8')

assert.match(productsPage, /useSearchParams/, 'Products list settings must come from the URL')
assert.match(productsPage, /const listPath = routePrefix === 'admin' \? '\/admin\/products' : '\/store-keeper\/inventory'/, 'Each role must return to its own Products list route')
assert.match(productsPage, /onSortingChange=/, 'Products sorting must be controlled and restorable')
assert.match(productsPage, /saveProductsListScroll/, 'Product navigation must remember list scroll')
assert.match(productsPage, /state=\{\{\s*returnTo/s, 'View links must carry the originating list URL')
assert.match(productsPage, /fromProductsList: true/, 'List navigation must identify its origin for safe restoration')
assert.match(productDetailPage, /getSafeProductsReturnUrl\(navigationState\?\.returnTo, backPath, window\.location\.origin\)/, 'Detail returns must validate against the role-specific fallback path')
assert.match(productDetailPage, /restoreProductsScroll/, 'Breadcrumb returns must request list scroll restoration')
assert.match(productDetailPage, /navigationState\?\.fromProductsList === true && navigationState\.returnTo === returnTo/, 'Direct detail routes must not inherit stale list scroll state')
assert.match(productDetailPage, /state=\{hasSafeReturnContext \? \{ restoreProductsScroll: true \} : undefined\}/, 'Only a validated list return restores scroll')
assert.match(productDetailPage, /to=\{returnTo\}/, 'The Products breadcrumb must use the safe originating list URL')

assert.match(productDetailPage, /const canEdit = allowEdit && product\.isActive/, 'Inactive historical product details must not expose unavailable catalog editing')
assert.match(productDetailPage, /const canEditCosting = allowEditCosting && product\.isActive/, 'Inactive historical product details must not expose unavailable costing editing')

console.log('Products list navigation checks passed')
