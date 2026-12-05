import assert from 'node:assert/strict'

import { sortByMostRecentCompletion } from './requestDates.ts'

const requests = [
  { id: 'older', completedAt: '2026-10-01T09:00:00.000Z' },
  { id: 'unavailable', completedAt: null },
  { id: 'newer', completedAt: '2026-11-15T09:00:00.000Z' },
]

assert.deepEqual(
  sortByMostRecentCompletion(requests).map((request) => request.id),
  ['newer', 'older', 'unavailable'],
  'completed requests sort by their actual completion event with unknown dates last',
)
assert.deepEqual(requests.map((request) => request.id), ['older', 'unavailable', 'newer'], 'sorting does not mutate the source list')
console.log('Completed request ordering checks passed')
