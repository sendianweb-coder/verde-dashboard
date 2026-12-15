import { useState } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'

import { ProjectOptionSelect } from '@/components/shared/ProjectOptionSelect'

import { PageHeader } from '@/components/layout/PageHeader'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useCreateInvoice, useInvoices } from '@/hooks/useAccounts'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { useRuntimeSettings } from '@/hooks/useSettings'
import { useProject } from '@/hooks/useProjects'
import { formatDecimal, isValidAmount } from '@/lib/accountsDecimal'
import { getErrorMessage } from '@/lib/errors'
import { formatInvoiceNumber } from './invoiceFormat'
import type { InvoiceStatus } from '@/types/accounts'
import type { ProjectOption } from '@/types/project'
import { AccountsQueryState } from './components/AccountsQueryState'
import { useAccountsAccess } from './useAccountsAccess'

const PAGE_SIZE = 20

interface DraftItem {
  description: string
  quantity: string
  unitPrice: string
  taxRate: string
}

const emptyItem = (taxRate = ''): DraftItem => ({ description: '', quantity: '1', unitPrice: '', taxRate })
type InvoiceBrowseState = { status: '' | InvoiceStatus; offset: number; projectId: string }
type InvoiceDraftState = { started: boolean; form: { customerId: string; projectId: string; notes: string; currency: string; discount: string }; items: DraftItem[] }
const validateInvoiceBrowse = (value: unknown): InvoiceBrowseState | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as InvoiceBrowseState
  return typeof candidate.status === 'string' && Number.isSafeInteger(candidate.offset) && candidate.offset >= 0 && typeof candidate.projectId === 'string' ? candidate : null
}
const validateInvoiceDraft = (value: unknown): InvoiceDraftState | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as InvoiceDraftState
  const form = candidate.form
  return typeof candidate.started === 'boolean' && Boolean(form) && ['customerId', 'projectId', 'notes', 'currency', 'discount'].every((key) => typeof form[key as keyof typeof form] === 'string') && Array.isArray(candidate.items) && candidate.items.every((item) => item && ['description', 'quantity', 'unitPrice', 'taxRate'].every((key) => typeof item[key as keyof DraftItem] === 'string')) ? candidate : null
}

export function AccountsInvoicesPage() {
  const { canManage } = useAccountsAccess()
  const runtime = useRuntimeSettings()
  const invoiceDefaults = runtime.data?.accounting
  const [searchParams, setSearchParams] = useSearchParams()
  const linkedProject = searchParams.get('projectId') ?? ''
  const [browse, setBrowse] = usePageSessionState<InvoiceBrowseState>('accounts-invoices-browse', { status: '', offset: 0, projectId: linkedProject }, true, validateInvoiceBrowse)
  const status = browse.status
  const offset = browse.projectId === linkedProject ? browse.offset : 0
  const defaultDraft: InvoiceDraftState = { started: false, form: { customerId: '', projectId: linkedProject, notes: '', currency: invoiceDefaults?.defaultCurrency ?? '', discount: '' }, items: [emptyItem(invoiceDefaults?.defaultTaxRate)] }
  const [draft, setDraft, clearDraft, draftRestored] = usePageSessionState<InvoiceDraftState>('invoice-create-draft', defaultDraft, true, validateInvoiceDraft)
  const [createOpen, setCreateOpen] = useState(Boolean(linkedProject) || (draftRestored && draft.started))

  // Hub links land here with ?projectId=; the list is then server-filtered on that project.
  const invoices = useInvoices({
    limit: PAGE_SIZE,
    offset,
    ...(status ? { status } : {}),
    ...(linkedProject ? { projectId: linkedProject } : {}),
  })
  const createInvoice = useCreateInvoice()

  // Real project name for the dialog prefill and the list chip; fetched only for the linked id.
  const linkedProjectQuery = useProject(linkedProject)
  const linkedProjectOption: ProjectOption | null = linkedProjectQuery.data
    ? { id: linkedProjectQuery.data.project.id, name: linkedProjectQuery.data.project.name }
    : null

  const clearProjectFilter = () => {
    if (linkedProject) {
      searchParams.delete('projectId')
      setSearchParams(searchParams, { replace: true })
      setBrowse((current) => ({ ...current, projectId: '', offset: 0 }))
    }
  }

  const form = linkedProject ? { ...draft.form, projectId: linkedProject } : draft.form
  const items = draft.items
  const updateForm = (patch: Partial<InvoiceDraftState['form']>) => setDraft((current) => ({ ...current, started: true, form: { ...current.form, ...patch } }))
  const updateItems = (nextItems: DraftItem[]) => setDraft((current) => ({ ...current, started: true, items: nextItems }))

  const itemsValid = items.every(
    (item) => item.description.trim() && isValidAmount(item.quantity, false) && isValidAmount(item.unitPrice) && (!item.taxRate || isValidAmount(item.taxRate)),
  )
  const canSubmit = canManage && form.customerId.trim().length > 0 && items.length > 0 && itemsValid

  const resetForm = () => clearDraft()

  const submit = async () => {
    try {
      await createInvoice.mutateAsync({
        customerId: form.customerId.trim(),
        ...(form.projectId.trim() ? { projectId: form.projectId.trim() } : {}),
        currency: form.currency,
        ...(form.discount ? { discount: form.discount } : {}),
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
        items: items.map((item) => ({
          description: item.description.trim(),
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          ...(item.taxRate ? { taxRate: item.taxRate } : {}),
        })),
      })
      toast.success('Draft invoice created')
      setCreateOpen(false)
      resetForm()
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'create' }))
    }
  }

  const total = invoices.data?.pagination.total ?? 0
  const hasNext = offset + PAGE_SIZE < total

  return (
    <div>
      <PageHeader
        title="Invoices"
        subtitle="Draft, issue, and collect customer invoices."
        action={
          canManage ? (
            <Button
              type="button"
              onClick={() => {
                if (linkedProject && !form.projectId) {
                  updateForm({ projectId: linkedProject })
                }
                resetForm()
                setCreateOpen(true)
              }}
            >
              <Plus className="size-4" /> New invoice
            </Button>
          ) : null
        }
      />

      {linkedProject ? (
        <div className="mb-4 inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-sm">
          <span className="text-text-secondary">Project:</span>
          <span className="font-medium text-text-primary">{linkedProjectOption?.name ?? linkedProject}</span>
          <button
            type="button"
            aria-label="Clear project filter"
            className="rounded p-1 text-text-secondary hover:bg-surface hover:text-text-primary"
            onClick={clearProjectFilter}
          >
            <X className="size-4" />
          </button>
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          <span className="text-text-secondary">Status</span>
          <select
            className="h-9 rounded-lg border border-border bg-background px-3 text-sm"
            value={status}
            onChange={(event) => setBrowse((current) => ({ ...current, status: event.target.value as '' | InvoiceStatus, offset: 0, projectId: linkedProject }))}
          >
            <option value="">All statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="ISSUED">Issued</option>
            <option value="PARTIALLY_PAID">Partially paid</option>
            <option value="PAID">Paid</option>
            <option value="OVERDUE">Overdue</option>
            <option value="VOID">Void</option>
          </select>
        </label>
      </div>

      <AccountsQueryState isLoading={invoices.isLoading} error={invoices.error} onRetry={() => void invoices.refetch()} />

      {!invoices.isLoading && !invoices.error ? (
        <>
          <div className="overflow-hidden rounded-xl border border-border bg-surface-raised">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Number</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Issued</TableHead>
                  <TableHead>Due</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.data && invoices.data.data.length > 0 ? (
                  invoices.data.data.map((invoice) => (
                    <TableRow key={invoice.id}>
                      <TableCell className="font-mono text-xs">{formatInvoiceNumber(invoice)}</TableCell>
                      <TableCell className="max-w-[12rem] truncate font-mono text-xs">{invoice.customerId}</TableCell>
                      <TableCell>{invoice.issueDate ? new Date(invoice.issueDate).toLocaleDateString() : '—'}</TableCell>
                      <TableCell>{invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString() : '—'}</TableCell>
                      <TableCell><StatusBadge status={invoice.status} /></TableCell>
                      <TableCell className="text-right tabular-nums">{formatDecimal(invoice.totalAmount)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatDecimal(invoice.balanceDue)}</TableCell>
                      <TableCell className="text-right">
                        <Button asChild variant="ghost" size="sm">
                          <Link to={`/accounts/invoices/${invoice.id}`}>View</Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={8} className="py-10 text-center text-sm text-text-secondary">
                      No invoices match this filter.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          <div className="mt-3 flex items-center justify-between text-sm text-text-secondary">
            <span>{total} invoices</span>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" size="sm" disabled={offset === 0} onClick={() => setBrowse((current) => ({ ...current, projectId: linkedProject, offset: Math.max(0, offset - PAGE_SIZE) }))}>Previous</Button>
              <Button type="button" variant="secondary" size="sm" disabled={!hasNext} onClick={() => setBrowse((current) => ({ ...current, projectId: linkedProject, offset: offset + PAGE_SIZE }))}>Next</Button>
            </div>
          </div>
        </>
      ) : null}

      <Dialog open={createOpen} onOpenChange={(open) => { setCreateOpen(open); if (!open) resetForm() }}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>New draft invoice</DialogTitle>
            <DialogDescription>The invoice is created as a draft. Issue it to post revenue to the ledger.</DialogDescription>
            {form.currency !== runtime.data?.ledgerCurrency ? <p role="status" className="text-sm text-pending-text">This draft cannot be issued unless its currency matches the {runtime.data?.ledgerCurrency} ledger. Currency conversion is not supported.</p> : null}
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Customer ID</span>
              <Input value={form.customerId} onChange={(event) => updateForm({ customerId: event.target.value })} placeholder="CUS-001" />
            </label>
            <div className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Project link (optional)</span>
              <ProjectOptionSelect
                id="invoice-project"
                value={form.projectId}
                selectedOption={
                  form.projectId
                    ? linkedProjectOption?.id === form.projectId
                      ? linkedProjectOption
                      : { id: form.projectId, name: form.projectId }
                    : null
                }
                onChange={(option) => {
                  updateForm({ projectId: option?.id ?? '' })
                  if (linkedProject) {
                    searchParams.delete('projectId')
                    setSearchParams(searchParams, { replace: true })
                    setBrowse((current) => ({ ...current, projectId: '', offset: 0 }))
                  }
                }}
              />
            </div>
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Currency</span>
              <Input value={form.currency} maxLength={3} onChange={(event) => updateForm({ currency: event.target.value.toUpperCase() })} />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Discount (optional)</span>
              <Input value={form.discount} inputMode="decimal" onChange={(event) => updateForm({ discount: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm sm:col-span-2">
              <span className="font-medium text-text-primary">Notes (optional)</span>
              <Input value={form.notes} onChange={(event) => updateForm({ notes: event.target.value })} />
            </label>
          </div>

          <div className="mt-2 space-y-2">
            {items.map((item, index) => (
              <div key={index} className="grid gap-2 rounded-lg border border-border p-2 sm:grid-cols-[minmax(0,2fr)_90px_120px_100px_auto]">
                <Input
                  aria-label={`Line ${index + 1} description`}
                  placeholder="Description"
                  value={item.description}
                  onChange={(event) => {
                    const next = [...items]
                    next[index] = { ...next[index], description: event.target.value }
                    updateItems(next)
                  }}
                />
                <Input
                  aria-label={`Line ${index + 1} quantity`}
                  inputMode="decimal"
                  placeholder="Qty"
                  value={item.quantity}
                  onChange={(event) => {
                    const next = [...items]
                    next[index] = { ...next[index], quantity: event.target.value }
                    updateItems(next)
                  }}
                />
                <Input
                  aria-label={`Line ${index + 1} unit price`}
                  inputMode="decimal"
                  placeholder="Unit price"
                  value={item.unitPrice}
                  onChange={(event) => {
                    const next = [...items]
                    next[index] = { ...next[index], unitPrice: event.target.value }
                    updateItems(next)
                  }}
                />
                <Input
                  aria-label={`Line ${index + 1} tax rate`}
                  inputMode="decimal"
                  placeholder="Tax %"
                  value={item.taxRate}
                  onChange={(event) => {
                    const next = [...items]
                    next[index] = { ...next[index], taxRate: event.target.value }
                    updateItems(next)
                  }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove line ${index + 1}`}
                  disabled={items.length <= 1}
                  onClick={() => updateItems(items.filter((_, itemIndex) => itemIndex !== index))}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
            <Button type="button" variant="secondary" size="sm" onClick={() => updateItems([...items, emptyItem(invoiceDefaults?.defaultTaxRate)])}>
              <Plus className="size-4" /> Add line
            </Button>
          </div>

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)} disabled={createInvoice.isPending}>Cancel</Button>
            <Button type="button" onClick={() => void submit()} disabled={!canSubmit || createInvoice.isPending}>
              {createInvoice.isPending ? 'Creating…' : 'Create draft'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
