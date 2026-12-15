import assert from 'node:assert/strict'
import {
  clearPageSessionState,
  getPageSessionStateKey,
  readPageSessionState,
  writePageSessionState,
} from './pageSessionState.ts'

class MemoryStorage {
  values = new Map<string, string>()
  get length() { return this.values.size }
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
  key(index: number) { return [...this.values.keys()][index] ?? null }
  clear() { this.values.clear() }
}

const storage = new MemoryStorage()
const scope = { actorId: 'actor-1', role: 'admin', route: '/admin/projects', entity: 'draft:new' }
const otherActor = { ...scope, actorId: 'actor-2' }
const otherRole = { ...scope, role: 'employee' }
const otherRoute = { ...scope, route: '/admin/users' }
const otherEntity = { ...scope, entity: 'draft:project-2' }

assert.notEqual(getPageSessionStateKey(scope), getPageSessionStateKey(otherActor))
assert.notEqual(getPageSessionStateKey(scope), getPageSessionStateKey(otherRole))
assert.notEqual(getPageSessionStateKey(scope), getPageSessionStateKey(otherRoute))
assert.notEqual(getPageSessionStateKey(scope), getPageSessionStateKey(otherEntity))
writePageSessionState(storage, scope, { name: 'Planting', profileName: 'Profile stays safe', authData: 'never', authenticationSession: 'never', password: 'never', apiCredential: 'never', proof: 'never', file: { name: 'image.png' }, fileName: 'never', uploadedFile: 'never', imageUrl: 'blob:private', lines: [{ quantity: '3', objectUrl: 'blob:private' }] })
assert.deepEqual(readPageSessionState(storage, scope), { name: 'Planting', profileName: 'Profile stays safe', lines: [{ quantity: '3' }] })
assert.equal(readPageSessionState(storage, otherActor), null)
assert.equal(readPageSessionState(storage, otherRole), null)
assert.equal(readPageSessionState(storage, otherRoute), null)
assert.equal(readPageSessionState(storage, otherEntity), null)

clearPageSessionState(storage)
storage.setItem(getPageSessionStateKey(scope), '{bad json')
assert.equal(readPageSessionState(storage, scope), null)
storage.setItem(getPageSessionStateKey(scope), JSON.stringify({ version: 999, value: { name: 'stale' } }))
assert.equal(readPageSessionState(storage, scope), null)
writePageSessionState(storage, scope, { value: 'previous draft' })
writePageSessionState(storage, scope, { value: 'x'.repeat(500_000) })
assert.equal(readPageSessionState(storage, scope), null, 'oversized drafts must not leave an older stale value restorable')

const quotaBacking = new MemoryStorage()
writePageSessionState(quotaBacking, scope, { safe: 'older' })
const quotaStorage = {
  getItem: (key: string) => quotaBacking.getItem(key),
  setItem() { throw new Error('quota exceeded') },
  removeItem: (key: string) => quotaBacking.removeItem(key),
}
writePageSessionState(quotaStorage, scope, { safe: 'latest in memory' })
assert.deepEqual(readPageSessionState(quotaStorage, scope), { safe: 'latest in memory' })
assert.equal(quotaBacking.getItem(getPageSessionStateKey(scope)), null, 'failed writes must not leave stale storage when the old entry can be removed')

const blockedStorage = {
  getItem() { throw new Error('blocked') },
  setItem() { throw new Error('blocked') },
  removeItem() { throw new Error('blocked') },
  key() { throw new Error('blocked') },
  get length(): number { throw new Error('blocked') },
}
writePageSessionState(blockedStorage, scope, { safe: 'in-memory fallback' })
assert.deepEqual(readPageSessionState(blockedStorage, scope), { safe: 'in-memory fallback' })
clearPageSessionState(storage)
assert.equal(readPageSessionState(storage, scope), null)
assert.equal(readPageSessionState(blockedStorage, scope), null)

console.log('page session state checks passed')
