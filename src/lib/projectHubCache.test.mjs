import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

// Keep the in-repo assertion set for the mutation cache callbacks (legacy coverage).
const invalidated = []
const queryClient = { invalidateQueries: ({ queryKey }) => { invalidated.push(queryKey); return Promise.resolve() } }
const dependencies = {
  '@tanstack/react-query': { useMutation: (options) => options, useQueryClient: () => queryClient },
  '@/api/projectHub.api': {},
  '@/lib/projectHub/pagination': { PROJECT_PAGE_SIZE: 20 },
  './useAccounts': { accountsQueryKeys: { all: ['accounts'] } },
  './useProducts': { productsQueryKeys: { all: ['products'] } },
  './useRequests': { requestsQueryKeys: { all: ['requests'] } },
  './useProjects': { projectsQueryKeys: { all: ['projects'], detail: (id) => ['projects', 'detail', id] } },
}
let source = readFileSync(new URL('../hooks/useProjectHub.ts', import.meta.url), 'utf8')
let compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
let exports = {}
vm.runInNewContext(compiled, {
  exports,
  require: (name) => {
    assert.ok(name in dependencies, `Unexpected dependency: ${name}`)
    return dependencies[name]
  },
})

exports.useCreateProjectTransfer('source').onSuccess({ fromProjectId: 'source', toProjectId: 'destination', items: [] })
assert.ok(invalidated.some((key) => key[0] === 'accounts'))

source = readFileSync(new URL('./projectHub/activity.ts', import.meta.url), 'utf8')
compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
exports = {}
vm.runInNewContext(compiled, {
  exports,
  require: () => ({}),
})

// The two people columns never merge: requester from the work order, recorder from the movement.
const movement = { kind: 'INTERNAL_USE', fromProjectId: null, toProjectId: 'p1', orderId: null }
assert.equal(exports.activityCounterpart(movement, 'p1'), 'Warehouse')
assert.equal(exports.activityDirection(movement, 'p1'), 'in')
console.log('project hub movement cache checks passed')
