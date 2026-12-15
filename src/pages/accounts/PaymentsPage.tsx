import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'

import { PageHeader } from '@/components/layout/PageHeader'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useInvoices, usePayments, useReversePayment } from '@/hooks/useAccounts'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { formatDecimal } from '@/lib/accountsDecimal'
import { getErrorMessage } from '@/lib/errors'
import type { Payment } from '@/types/accounts'
import { AccountsQueryState } from './components/AccountsQueryState'
import { ConfirmDialog } from './components/ConfirmDialog'
import { formatInvoiceNumber, formatPaymentNumber } from './invoiceFormat'
import { useAccountsAccess } from './useAccountsAccess'

const PAGE_SIZE = 20

const validatePaymentsBrowse = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as { invoiceFilter?: unknown; offset?: unknown }
  return typeof candidate.invoiceFilter === 'string' && Number.isSafeInteger(candidate.offset) && Number(candidate.offset) >= 0 ? candidate as { invoiceFilter: string; offset: number } : null
}

export function AccountsPaymentsPage() {
  const { canManage } = useAccountsAccess()
  const [browse, setBrowse] = usePageSessionState('accounts-payments-browse', { invoiceFilter: '', offset: 0 }, true, validatePaymentsBrowse)
  const { invoiceFilter, offset } = browse
  const [reversing, setReversing] = useState<Payment | null>(null)
  const [reason, setReason, clearReason] = usePageSessionState(`payment-reversal-reason:${reversing?.id ?? 'none'}`, '')

  const payments = usePayments({ limit: PAGE_SIZE, offset, ...(invoiceFilter ? { invoiceId: invoiceFilter } : {}) })
  const invoices = useInvoices({ limit: 100, offset: 0 }, true)
  const reversePayment = useReversePayment()

  const invoiceLabel = (invoiceId: string) => {
    const match = invoices.data?.data.find((invoice) => invoice.id === invoiceId)
    return match ? formatInvoiceNumber(match) : invoiceId
  }

  const submitReversal = async () => {
    if (!reversing) return
    try {
      const refreshed = await payments.refetch()
      const latestPayment = refreshed.data?.data.find((payment) => payment.id === reversing.id)
      if (refreshed.isError || latestPayment?.status !== 'COMPLETED') {
        toast.error('This payment is no longer available to reverse. Your reason is retained; review the latest payment.')
        return
      }
      await reversePayment.mutateAsync({ id: latestPayment.id, reason: reason.trim() })
      toast.success('Payment reversed')
      clearReason()
      setReversing(null)
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'cancel' }))
    }
  }

  const total = payments.data?.pagination.total ?? 0
  const hasNext = offset + PAGE_SIZE < total

  return (
    <div>
      <PageHeader title="Payments" subtitle="Customer receipts recorded against issued invoices." />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          <span className="text-text-secondary">Invoice</span>
          <select
            className="h-9 min-w-[16rem] rounded-lg border border-border bg-background px-3 text-sm"
            value={invoiceFilter}
            onChange={(event) => setBrowse({ invoiceFilter: event.target.value, offset: 0 })}
          >
            <option value="">All invoices</option>
            {(invoices.data?.data ?? []).map((invoice) => (
              <option key={invoice.id} value={invoice.id}>
                {formatInvoiceNumber(invoice)} — {formatDecimal(invoice.balanceDue)} due
              </option>
            ))}
          </select>
        </label>
        {invoiceFilter ? (
          <Button asChild variant="secondary" size="sm">
            <Link to={`/accounts/invoices/${invoiceFilter}`}>Open invoice</Link>
          </Button>
        ) : null}
      </div>

      <AccountsQueryState isLoading={payments.isLoading} error={payments.error} onRetry={() => void payments.refetch()} />

      {!payments.isLoading && !payments.error ? (
        <>
          <div className="overflow-hidden rounded-xl border border-border bg-surface-raised">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Payment</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Invoice</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.data && payments.data.data.length > 0 ? (
                  payments.data.data.map((payment) => (
                    <TableRow key={payment.id}>
                      <TableCell className="font-mono text-xs">{formatPaymentNumber(payment)}</TableCell>
                      <TableCell>{new Date(payment.paymentDate).toLocaleDateString()}</TableCell>
                      <TableCell>
                        <Link className="font-mono text-xs underline" to={`/accounts/invoices/${payment.invoiceId}`}>
                          {invoiceLabel(payment.invoiceId)}
                        </Link>
                      </TableCell>
                      <TableCell className="text-xs">{payment.method.replace(/_/g, ' ')}</TableCell>
                      <TableCell>{payment.reference ?? '—'}</TableCell>
                      <TableCell><StatusBadge status={payment.status} /></TableCell>
                      <TableCell className="text-right tabular-nums">{formatDecimal(payment.amount)}</TableCell>
                      <TableCell className="text-right">
                        {canManage && payment.status === 'COMPLETED' ? (
                          <Button type="button" variant="ghost" size="sm" className="text-error" onClick={() => setReversing(payment)}>Reverse</Button>
                        ) : (
                          <span className="text-xs text-text-muted">{payment.reversalReason ?? ''}</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={8} className="py-10 text-center text-sm text-text-secondary">No payments recorded.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          <div className="mt-3 flex items-center justify-between text-sm text-text-secondary">
            <span>{total} payments</span>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" size="sm" disabled={offset === 0} onClick={() => setBrowse((current) => ({ ...current, offset: Math.max(0, offset - PAGE_SIZE) }))}>Previous</Button>
              <Button type="button" variant="secondary" size="sm" disabled={!hasNext} onClick={() => setBrowse((current) => ({ ...current, offset: offset + PAGE_SIZE }))}>Next</Button>
            </div>
          </div>
        </>
      ) : null}

      <ConfirmDialog
        open={Boolean(reversing)}
        onOpenChange={(open) => { if (!open) { clearReason(); setReversing(null) } }}
        title="Reverse this payment?"
        description="The payment remains visible as REVERSED and a reversing journal entry restores the invoice balance."
        confirmLabel="Reverse payment"
        isPending={reversePayment.isPending}
        onConfirm={() => void submitReversal()}
      >
        <label className="grid gap-1 text-sm">
          <span className="font-medium text-text-primary">Reason</span>
          <Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Why is this payment being reversed?" />
        </label>
      </ConfirmDialog>
    </div>
  )
}
