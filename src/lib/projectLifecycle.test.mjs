import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { QueryClient } from '@tanstack/react-query'
import * as jsx from 'react/jsx-runtime'

function load(path, dependencies) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8')
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText
  const exports = {}
  vm.runInNewContext(compiled, { exports, require: (name) => {
    assert.ok(name in dependencies, `Unexpected dependency: ${name}`)
    return dependencies[name]
  } })
  return exports
}
const plain = (value) => JSON.parse(JSON.stringify(value))
const requests = []
const api = load('../api/projects.api.ts', {
  '@/api/client': { apiClient: {
    get: async (...args) => { requests.push(args); return { data: { data: [] } } },
    patch: async (...args) => { requests.push(args); return { data: { data: { id: 'p1', isActive: args[1].isActive } } } },
  } },
})
await api.getProjects()
assert.equal(requests.at(-1)[1]?.params?.includeInactive, undefined)
await api.getProjects({ includeInactive: true })
assert.equal(requests.at(-1)[1]?.params?.includeInactive, true, 'Management listing must opt into inactive records')
const controller = new AbortController()
await api.getProjectOptions({ search: 'Example', limit: 20, offset: 20 }, controller.signal)
assert.deepEqual(plain(requests.at(-1)[1]?.params), { search: 'Example', limit: 20, offset: 20 })
assert.equal(requests.at(-1)[1]?.signal, controller.signal, 'Paginated option searches must be abortable for stale-response safety')

const client = new QueryClient()
const hooks = load('../hooks/useProjects.ts', {
  '@tanstack/react-query': { useQuery: (options) => options, useMutation: (options) => options, useQueryClient: () => client },
  '@/api/projects.api': api,
})
const active = hooks.useProjects()
const management = hooks.useProjects({ includeInactive: true })
assert.notDeepEqual(plain(active.queryKey), plain(management.queryKey), 'Management data cannot leak into active-only query cache')
await active.queryFn()
assert.equal(requests.at(-1)[1]?.params?.includeInactive, undefined)
await management.queryFn()
assert.equal(requests.at(-1)[1]?.params?.includeInactive, true)
const optionKey = hooks.projectsQueryKeys.options({ search: 'Existing project' })
const detailKey = hooks.projectsQueryKeys.detail('p1')
for (const key of [active.queryKey, management.queryKey, optionKey, detailKey]) client.setQueryData(key, [])
const update = hooks.useUpdateProject()
assert.equal((await update.mutationFn({ id: 'p1', payload: { isActive: true } })).isActive, true)
assert.deepEqual(plain(requests.at(-1)), ['/projects/p1', { isActive: true }])
update.onSuccess()
for (const key of [active.queryKey, management.queryKey, optionKey, detailKey]) {
  assert.equal(client.getQueryState(key).isInvalidated, true, 'Reactivation refreshes management, selectors and project details')
}

let role = 'ADMIN'
let pending = false
let failure = null
const mutations = []
const toasts = []
let listParams
const projects = [
  { id: 'p1', name: 'Inactive project', isActive: false, createdAt: '2026-12-01', assignments: [] },
  { id: 'p2', name: 'Active project', isActive: true, createdAt: '2026-12-01', assignments: [] },
]
const mutation = {
  get isPending() { return pending },
  get variables() { return { id: 'p1', payload: { isActive: true } } },
  mutateAsync: async (args) => { mutations.push(plain(args)); if (failure) throw failure },
}
const component = (name) => name
const names = (values) => Object.fromEntries(values.map((name) => [name, component(name)]))
const { ProjectsManagementPage } = load('../pages/shared/ProjectsManagementPage.tsx', {
  'react/jsx-runtime': jsx,
  react: { useState: (value) => [value, () => {}], useMemo: (fn) => fn(), useEffect: () => {}, useDeferredValue: (value) => value },
  'react-router-dom': { Link: 'Link', useLocation: () => ({ pathname: '/admin/projects', search: '' }) },
  sonner: { toast: { success: (message) => toasts.push(['success', message]), error: (message) => toasts.push(['error', message]) } },
  'lucide-react': names(['Eye', 'Filter', 'MoreHorizontal', 'Pencil', 'Power', 'Shapes', 'UsersRound']),
  '@/components/layout/PageHeader': names(['PageHeader']),
  '@/components/shared/ConfirmDialog': names(['ConfirmDialog']),
  '@/components/shared/DataTable': names(['DataTable']),
  '@/components/shared/DialogFormActions': names(['DialogFormActions']),
  '@/components/ui/button': names(['Button']),
  '@/components/ui/checkbox': names(['Checkbox']),
  '@/components/ui/dialog': names(['Dialog', 'DialogContent', 'DialogDescription', 'DialogHeader', 'DialogTitle']),
  '@/components/ui/dropdown-menu': names(['DropdownMenu', 'DropdownMenuCheckboxItem', 'DropdownMenuContent', 'DropdownMenuItem', 'DropdownMenuLabel', 'DropdownMenuSeparator', 'DropdownMenuTrigger']),
  '@/components/ui/input': names(['Input']),
  '@/hooks/useProjects': {
    useProjects: (params) => { listParams = params; return { data: projects } },
    useCreateProject: () => mutation, useUpdateProject: () => mutation, useDeactivateProject: () => mutation,
  },
  '@/hooks/useUsers': { useAssignableProjectUsers: () => ({ data: { data: [] } }) },
  '@/hooks/usePageSessionState': { usePageSessionState: (key, value) => [key === 'project-list-filters' ? { status: 'inactive', date: 'all' } : value, () => {}, () => {}] },
  '@/lib/errors': { getErrorMessage: (error) => error?.message ?? 'Unknown error' },
  '@/lib/roles': { hasAdminPowers: (value) => ['ADMIN', 'SUPER_ADMIN'].includes(value) },
  '@/lib/utils': { cn: (...values) => values.join(' ') },
  '@/store/authStore': { useAuthStore: (selector) => selector({ user: { role } }) },
})
function nodes(node) {
  if (Array.isArray(node)) return node.flatMap(nodes)
  if (!node || typeof node !== 'object' || !node.props) return []
  return [node, ...nodes(node.props.children)]
}
function actionsFor(project) {
  const tree = ProjectsManagementPage({ projectDetailBasePath: '/admin/projects' })
  assert.equal(listParams?.includeInactive, true)
  const table = nodes(tree).find((node) => node.type === 'DataTable')
  assert.deepEqual(table.props.data.map((project) => project.id), ['p1'], 'Inactive filter must show inactive project records')
  const cell = table.props.columns.find((column) => column.id === 'actions').cell({ row: { original: project } })
  return nodes(cell).filter((node) => node.type === 'DropdownMenuItem')
}
function label(node) { return nodes(node).flatMap((item) => item.props.children).filter((item) => typeof item === 'string').join('') }
for (role of ['ADMIN', 'SUPER_ADMIN', 'EMPLOYEE', 'STORE_KEEPER']) {
  const reactivate = actionsFor(projects[0]).find((node) => label(node) === 'Reactivate')
  assert.ok(reactivate, `${role} needs a Reactivate action`)
  await reactivate.props.onSelect()
  assert.deepEqual(mutations.at(-1), { id: 'p1', payload: { isActive: true } })
  assert.deepEqual(toasts.at(-1), ['success', 'Project reactivated'])
  assert.equal(actionsFor(projects[1]).some((node) => label(node) === 'Reactivate'), false)
}
role = 'ADMIN'
pending = true
assert.equal(actionsFor(projects[0]).find((node) => label(node) === 'Reactivating...')?.props.disabled, true)
pending = false
failure = new Error('Unable to reactivate project')
await actionsFor(projects[0]).find((node) => label(node) === 'Reactivate').props.onSelect()
assert.deepEqual(toasts.at(-1), ['error', failure.message])
for (role of ['ACCOUNTANT', 'CUSTOMER']) assert.equal(actionsFor(projects[0]).length, 0, `${role} must not gain mutation controls`)
console.log('Project active-only API, management cache isolation, reactivation invalidation, filtering and action checks passed')
