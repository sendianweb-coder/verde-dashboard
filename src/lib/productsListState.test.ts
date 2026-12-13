import assert from 'node:assert/strict'
import {
  clearProductsListScroll,
  getProductsListScrollStorageKey,
  getSafeProductsReturnUrl,
  parseProductsListScrollPosition,
  parseProductsListState,
  saveProductsListScroll,
  serializeProductsListState,
  takeProductsListScroll,
} from './productsListState.ts'

const state = parseProductsListState(new URLSearchParams(
  'search=ficus&category=indoor&stock=instock&featured=true&published=false&page=3&pageSize=50&sort=name%3Adesc&sort=category_name%3Aasc',
))
assert.deepEqual(state, {
  search: 'ficus',
  category: 'indoor',
  stock: 'instock',
  featured: 'true',
  published: 'false',
  pageIndex: 2,
  pageSize: 50,
  sorting: [{ id: 'name', desc: true }, { id: 'category_name', desc: false }],
})
assert.equal(
  serializeProductsListState(state),
  'search=ficus&category=indoor&stock=instock&featured=true&published=false&page=3&pageSize=50&sort=name%3Adesc&sort=category_name%3Aasc',
)

const malformed = parseProductsListState(new URLSearchParams(
  'category=%20bad%20&stock=invalid&featured=yes&published=all&page=-2&pageSize=1000&sort=actions%3Adesc&sort=name%3Aside&sort=price%3Aasc%3Aextra',
))
assert.deepEqual(malformed, {
  search: '',
  category: 'all',
  stock: 'all',
  featured: 'all',
  published: 'all',
  pageIndex: 0,
  pageSize: 20,
  sorting: [],
})
for (const query of [
  'page=9007199254740992',
  'page=9007199254740990&pageSize=50',
  'page=2&page=3',
  'pageSize=20&pageSize=50',
]) {
  assert.equal(parseProductsListState(new URLSearchParams(query)).pageIndex, 0, query)
}
for (const query of ['pageSize=20.0', 'pageSize=2e1']) {
  assert.equal(parseProductsListState(new URLSearchParams(query)).pageSize, 20, query)
}
assert.equal(parseProductsListState(new URLSearchParams('page=3&pageSize=10')).pageIndex, 2)
assert.equal(parseProductsListState(new URLSearchParams('sort=name%3Adesc&sort=name%3Aasc')).sorting.length, 1)

const origin = 'https://verde.example'
assert.equal(
  getSafeProductsReturnUrl('/admin/products?search=ficus&page=3&pageSize=50&sort=name%3Adesc&bogus=1', '/admin/products', origin),
  '/admin/products?search=ficus&page=3&pageSize=50&sort=name%3Adesc',
)
assert.equal(getSafeProductsReturnUrl('https://outside.example/admin/products', '/admin/products', origin), '/admin/products')
assert.equal(getSafeProductsReturnUrl('/admin/products/extra', '/admin/products', origin), '/admin/products')
assert.equal(getSafeProductsReturnUrl('/admin/products?stock=broken&page=-1', '/admin/products', origin), '/admin/products')
assert.equal(
  getSafeProductsReturnUrl('/store-keeper/inventory?published=true', '/store-keeper/inventory', origin),
  '/store-keeper/inventory?published=true',
)
assert.equal(getSafeProductsReturnUrl('/admin/products', '/store-keeper/inventory', origin), '/store-keeper/inventory')

const values = new Map<string, string>()
const storage = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => { values.set(key, value) },
  removeItem: (key: string) => { values.delete(key) },
}
const returnTo = '/admin/products?page=3'
saveProductsListScroll(storage, returnTo, 864.5)
assert.equal(values.get(getProductsListScrollStorageKey(returnTo)), '864.5')
assert.equal(takeProductsListScroll(storage, returnTo), 864.5)
assert.equal(takeProductsListScroll(storage, returnTo), null)
saveProductsListScroll(storage, returnTo, -1)
assert.equal(takeProductsListScroll(storage, returnTo), null)
saveProductsListScroll(storage, returnTo, 10)
clearProductsListScroll(storage, returnTo)
assert.equal(takeProductsListScroll(storage, returnTo), null)
assert.equal(parseProductsListScrollPosition('Infinity'), null)
assert.equal(parseProductsListScrollPosition(-1), null)
assert.equal(parseProductsListScrollPosition('42'), 42)

const unavailableStorage = {
  getItem: () => { throw new Error('blocked') },
  setItem: () => { throw new Error('blocked') },
  removeItem: () => { throw new Error('blocked') },
}
saveProductsListScroll(unavailableStorage, returnTo, 10)
assert.equal(takeProductsListScroll(unavailableStorage, returnTo), null)
clearProductsListScroll(unavailableStorage, returnTo)

console.log('Products list state checks passed')
