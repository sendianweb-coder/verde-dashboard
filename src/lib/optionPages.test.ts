import assert from 'node:assert/strict'

import { mergeUniqueOptions } from './optionPages.ts'

const first = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]
assert.deepEqual(mergeUniqueOptions(first, [{ value: 'b', label: 'B2' }, { value: 'c', label: 'C' }]), [
  { value: 'a', label: 'A' },
  { value: 'b', label: 'B' },
  { value: 'c', label: 'C' },
])
assert.deepEqual(mergeUniqueOptions([], first), first)
assert.deepEqual(mergeUniqueOptions(first, []), first)
console.log('Option page merge deduplication checks passed')
