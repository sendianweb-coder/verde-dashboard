import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'

import { PageHeader } from '@/components/layout/PageHeader'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useCreateInvoice, useInvoices } from '@/hooks/useAccounts'
import { formatDecimal, isValidAmount } from '@/lib/accountsDecimal'
import { getErrorMessage } from '@/lib/errors'
import { formatInvoiceNumber } from './invoiceFormat'
import type { InvoiceStatus } from '@/types/accounts'
import { AccountsQueryState } from './components/AccountsQueryState'
import { useAccountsAccess } from './useAccountsAccess'

const PAGE_SIZE = 20

interface DraftItem {
  description: string
  quantity: string
  unitPrice: string
  taxRate: string
}

const emptyItem = (): DraftItem => ({ description: '', quantity: '1', unitPrice: '', taxRate: '' })

export function AccountsInvoicesPage() {
  const { canManage } = useAccountsAccess()
  const [status, setStatus] = useState<'' | InvoiceStatus>('')
  const [offset, setOffset] = useState(0)
  const [createOpen, setCreateOpen] = useState(false)

  const invoices = useInvoices({ limit: PAGE_SIZE, offset, ...(status ? { status } : {}) })
  const createInvoice = useCreateInvoice()

  const [form, setForm] = useState({ customerId: '', projectId: '', notes: '', currency: 'USD', discount: '' })
  const [items, setItems] = useState<DraftItem[]>([emptyItem()])

  const itemsValid = items.every(
    (item) => item.description.trim() && isValidAmount(item.quantity, false) && isValidAmount(item.unitPrice) && (!item.taxRate || isValidAmount(item.taxRate)),
  )
  const canSubmit = canManage && form.customerId.trim().length > 0 && items.length > 0 && itemsValid

  const resetForm = () => {
    setForm({ customerId: '', projectId: '', notes: '', currency: 'USD', discount: '' })
    setItems([emptyItem()])
  }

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
            <Button type="button" onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" /> New invoice
            </Button>
          ) : null
        }
      />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          <span className="text-text-secondary">Status</span>
          <select
            className="h-9 rounded-lg border border-border bg-background px-3 text-sm"
            value={status}
            onChange={(event) => { setStatus(event.target.value as '' | InvoiceStatus); setOffset(0) }}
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
              <Button type="button" variant="secondary" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>Previous</Button>
              <Button type="button" variant="secondary" size="sm" disabled={!hasNext} onClick={() => setOffset(offset + PAGE_SIZE)}>Next</Button>
            </div>
          </div>
        </>
      ) : null}

      <Dialog open={createOpen} onOpenChange={(open) => { setCreateOpen(open); if (!open) resetForm() }}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>New draft invoice</DialogTitle>
            <DialogDescription>The invoice is created as a draft. Issue it to post revenue to the ledger.</DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Customer ID</span>
              <Input value={form.customerId} onChange={(event) => setForm({ ...form, customerId: event.target.value })} placeholder="CUS-001" />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Project ID (optional)</span>
              <Input value={form.projectId} onChange={(event) => setForm({ ...form, projectId: event.target.value })} placeholder="Project reference" />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Currency</span>
              <Input value={form.currency} maxLength={3} onChange={(event) => setForm({ ...form, currency: event.target.value.toUpperCase() })} />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Discount (optional)</span>
              <Input value={form.discount} inputMode="decimal" onChange={(event) => setForm({ ...form, discount: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm sm:col-span-2">
              <span className="font-medium text-text-primary">Notes (optional)</span>
              <Input value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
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
                    setItems(next)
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
                    setItems(next)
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
                    setItems(next)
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
                    setItems(next)
                  }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove line ${index + 1}`}
                  disabled={items.length <= 1}
                  onClick={() => setItems(items.filter((_, itemIndex) => itemIndex !== index))}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
            <Button type="button" variant="secondary" size="sm" onClick={() => setItems([...items, emptyItem()])}>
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
