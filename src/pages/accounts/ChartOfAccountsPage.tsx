import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Lock, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import { PageHeader } from '@/components/layout/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAccountTree, useCreateAccount, useDeleteAccount, useUpdateAccount } from '@/hooks/useAccounts'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { getErrorMessage } from '@/lib/errors'
import type { AccountTreeNode, AccountType } from '@/types/accounts'
import { AccountsQueryState } from './components/AccountsQueryState'
import { ConfirmDialog } from './components/ConfirmDialog'
import { useAccountsAccess } from './useAccountsAccess'

const accountTypes: AccountType[] = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']
const EMPTY_ACCOUNT_FORM = { code: '', name: '', type: 'ASSET' as AccountType, parentId: '' }
const EMPTY_ACCOUNT_EDIT = { accountId: '', name: '', status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE', baseline: null as { name: string; status: 'ACTIVE' | 'INACTIVE' } | null }
const validateChartBrowse = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as { search?: unknown; expanded?: unknown }
  return typeof candidate.search === 'string' && candidate.expanded && typeof candidate.expanded === 'object' && !Array.isArray(candidate.expanded) && Object.values(candidate.expanded).every((item) => typeof item === 'boolean') ? candidate as { search: string; expanded: Record<string, boolean> } : null
}
const validateAccountForm = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as typeof EMPTY_ACCOUNT_FORM
  return typeof candidate.code === 'string' && typeof candidate.name === 'string' && accountTypes.includes(candidate.type) && typeof candidate.parentId === 'string' ? candidate : null
}
const validateAccountEdit = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as typeof EMPTY_ACCOUNT_EDIT
  const validBaseline = candidate.baseline === null || Boolean(candidate.baseline && typeof candidate.baseline.name === 'string' && ['ACTIVE', 'INACTIVE'].includes(candidate.baseline.status))
  return typeof candidate.accountId === 'string' && typeof candidate.name === 'string' && (candidate.status === 'ACTIVE' || candidate.status === 'INACTIVE') && validBaseline ? candidate : null
}

export function AccountsChartOfAccountsPage() {
  const { canManage } = useAccountsAccess()
  const tree = useAccountTree()
  const [browse, setBrowse] = usePageSessionState('accounts-chart-browse', { search: '', expanded: {} as Record<string, boolean> }, true, validateChartBrowse)
  const { search, expanded } = browse
  const setSearch = (search: string) => setBrowse((current) => ({ ...current, search }))
  const setExpanded = (update: Record<string, boolean> | ((current: Record<string, boolean>) => Record<string, boolean>)) => setBrowse((current) => ({ ...current, expanded: typeof update === 'function' ? update(current.expanded) : update }))
  const [form, setForm, clearForm, formRestored] = usePageSessionState('accounts-chart-create-draft', EMPTY_ACCOUNT_FORM, true, validateAccountForm)
  const [editForm, setEditForm, clearEditForm] = usePageSessionState('accounts-chart-edit-draft', EMPTY_ACCOUNT_EDIT, true, validateAccountEdit)
  const [addOpen, setAddOpen] = useState(formRestored && Boolean(form.code || form.name || form.parentId || form.type !== 'ASSET'))
  const [deleting, setDeleting] = useState<AccountTreeNode | null>(null)
  const editing = useMemo(() => flatten(tree.data ?? []).find((account) => account.id === editForm.accountId) ?? null, [editForm.accountId, tree.data])
  const editConflict = Boolean(editForm.accountId && (!editing || !editForm.baseline || editing.name !== editForm.baseline.name || editing.status !== editForm.baseline.status))

  const createAccount = useCreateAccount()
  const updateAccount = useUpdateAccount()
  const deleteAccount = useDeleteAccount()

  const filtered = useMemo(() => {
    if (!tree.data) return []
    const term = search.trim().toLowerCase()
    if (!term) return tree.data

    const filterNodes = (nodes: AccountTreeNode[]): AccountTreeNode[] =>
      nodes.flatMap((node) => {
        const children = filterNodes(node.children)
        const matches = node.code.includes(term) || node.name.toLowerCase().includes(term)
        return matches || children.length > 0 ? [{ ...node, children }] : []
      })

    return filterNodes(tree.data)
  }, [tree.data, search])

  const submitCreate = async () => {
    try {
      await createAccount.mutateAsync({
        code: form.code.trim(),
        name: form.name.trim(),
        type: form.type,
        ...(form.parentId ? { parentId: form.parentId } : {}),
      })
      toast.success('Account created')
      setAddOpen(false)
      clearForm()
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'create' }))
    }
  }

  const submitEdit = async () => {
    if (!editing || !editForm.baseline) return
    try {
      const refreshed = await tree.refetch()
      const latestAccount = flatten(refreshed.data ?? []).find((account) => account.id === editForm.accountId)
      if (refreshed.isError || !latestAccount || latestAccount.name !== editForm.baseline.name || latestAccount.status !== editForm.baseline.status) {
        toast.error('This account changed while you were editing. Your draft is retained; cancel to discard it.')
        return
      }
      await updateAccount.mutateAsync({ id: latestAccount.id, payload: { name: editForm.name.trim(), status: editForm.status } })
      toast.success('Account updated')
      clearEditForm()
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'update' }))
    }
  }

  const submitDelete = async () => {
    if (!deleting) return
    try {
      await deleteAccount.mutateAsync(deleting.id)
      toast.success('Account deleted')
      setDeleting(null)
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'delete' }))
    }
  }

  const parentOptions = flatten(tree.data ?? [])

  const renderRow = (node: AccountTreeNode, level = 0): ReactNode => {
    const hasChildren = node.children.length > 0
    const isExpanded = expanded[node.id] ?? level < 1

    return (
      <Fragment key={node.id}>
        <TableRow>
          <TableCell>
            <div className="flex items-center gap-2" style={{ paddingLeft: `${level * 16}px` }}>
              {hasChildren ? (
                <button
                  type="button"
                  className="rounded p-0.5 text-text-muted hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                  aria-label={isExpanded ? `Collapse ${node.name}` : `Expand ${node.name}`}
                  aria-expanded={isExpanded}
                  onClick={() => setExpanded((prev) => ({ ...prev, [node.id]: !isExpanded }))}
                >
                  {isExpanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                </button>
              ) : (
                <span className="w-5" aria-hidden="true" />
              )}
              <span className="font-mono text-xs text-text-secondary">{node.code}</span>
            </div>
          </TableCell>
          <TableCell className="font-medium text-text-primary">{node.name}</TableCell>
          <TableCell><Badge variant="secondary">{node.type}</Badge></TableCell>
          <TableCell>
            <Badge variant={node.status === 'ACTIVE' ? 'default' : 'secondary'}>{node.status}</Badge>
          </TableCell>
          <TableCell className="text-center">
            {node.isSystem ? (
              <span title="System account" className="inline-flex items-center gap-1 text-xs text-text-muted">
                <Lock className="size-3.5" aria-hidden="true" /> System
              </span>
            ) : null}
          </TableCell>
          <TableCell className="text-right">
            {canManage && !node.isSystem ? (
              <div className="flex justify-end gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setEditForm({ accountId: node.id, name: node.name, status: node.status, baseline: { name: node.name, status: node.status } })}
                >
                  Edit
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-error"
                  aria-label={`Delete ${node.name}`}
                  onClick={() => setDeleting(node)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ) : null}
          </TableCell>
        </TableRow>
        {hasChildren && isExpanded ? node.children.flatMap((child) => renderRow(child, level + 1)) : null}
      </Fragment>
    )
  }

  return (
    <div>
      <PageHeader
        title="Chart of Accounts"
        subtitle="Accounts that structure the ledger. Only active leaf accounts receive postings."
        action={
          canManage ? (
            <Button type="button" onClick={() => setAddOpen(true)}>
              <Plus className="size-4" /> Add account
            </Button>
          ) : null
        }
      />

      <div className="mb-4">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search code or name…"
          aria-label="Search accounts"
          className="max-w-sm"
        />
      </div>

      <AccountsQueryState isLoading={tree.isLoading} error={tree.error} onRetry={() => void tree.refetch()} />

      {!tree.isLoading && !tree.error ? (
        <div className="overflow-hidden rounded-xl border border-border bg-surface-raised">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Account name</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-center">Flags</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length > 0 ? (
                filtered.flatMap((node) => renderRow(node))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-sm text-text-secondary">
                    {search ? 'No accounts match your search.' : 'No accounts yet.'}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      ) : null}

      <Dialog open={addOpen} onOpenChange={(open) => { setAddOpen(open); if (!open) clearForm() }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add account</DialogTitle>
            <DialogDescription>Codes are four or more digits and cannot be changed later.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Code</span>
              <Input value={form.code} inputMode="numeric" onChange={(event) => setForm({ ...form, code: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Name</span>
              <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Type</span>
              <select
                className="h-9 rounded-lg border border-border bg-background px-3 text-sm"
                value={form.type}
                onChange={(event) => setForm({ ...form, type: event.target.value as AccountType })}
              >
                {accountTypes.map((type) => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Parent account (optional)</span>
              <select
                className="h-9 rounded-lg border border-border bg-background px-3 text-sm"
                value={form.parentId}
                onChange={(event) => setForm({ ...form, parentId: event.target.value })}
              >
                <option value="">None (top level)</option>
                {parentOptions.map((option) => (
                  <option key={option.id} value={option.id}>{option.code} — {option.name}</option>
                ))}
              </select>
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)} disabled={createAccount.isPending}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void submitCreate()}
              disabled={createAccount.isPending || !form.code.trim() || !form.name.trim()}
            >
              {createAccount.isPending ? 'Creating…' : 'Create account'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editForm.accountId)} onOpenChange={(open) => !open && clearEditForm()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit {editing?.name}</DialogTitle>
            <DialogDescription>Account codes and types are immutable after creation.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            {editConflict ? <p role="alert" className="rounded-lg border border-warning bg-pending-bg px-3 py-2 text-sm text-pending-text">This account changed or is no longer available. Your edit is retained but cannot be saved over the current record. Cancel to discard it.</p> : null}
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Name</span>
              <Input value={editForm.name} onChange={(event) => setEditForm({ ...editForm, name: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Status</span>
              <select
                className="h-9 rounded-lg border border-border bg-background px-3 text-sm"
                value={editForm.status}
                onChange={(event) => setEditForm({ ...editForm, status: event.target.value as 'ACTIVE' | 'INACTIVE' })}
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={clearEditForm} disabled={updateAccount.isPending}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void submitEdit()} disabled={updateAccount.isPending || editConflict || !editForm.name.trim()}>
              {updateAccount.isPending ? 'Saving…' : 'Save changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.name ?? 'account'}?`}
        description="Accounts with children or posted journal lines cannot be deleted. This cannot be undone."
        confirmLabel="Delete account"
        isPending={deleteAccount.isPending}
        onConfirm={() => void submitDelete()}
      />
    </div>
  )
}

function flatten(nodes: AccountTreeNode[]): AccountTreeNode[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children)])
}
