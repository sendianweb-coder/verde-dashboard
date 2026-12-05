import type { InternalRequest } from '@/types/request'

export function sortByMostRecentCompletion(requests: InternalRequest[]) {
  return [...requests].sort((left, right) => {
    const leftCompletedAt = left.completedAt ? new Date(left.completedAt).getTime() : 0
    const rightCompletedAt = right.completedAt ? new Date(right.completedAt).getTime() : 0
    return rightCompletedAt - leftCompletedAt
  })
}
