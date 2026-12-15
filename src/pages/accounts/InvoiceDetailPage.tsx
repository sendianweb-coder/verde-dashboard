import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'

import { PageHeader } from '@/components/layout/PageHeader'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  useAccounts,
  useCreatePayment,
  useInvoice,
  useIssueInvoice,
  useReversePayment,
  useVoidInvoice,
} from '@/hooks/useAccounts'
import { formatDecimal, isValidAmount, decimalsEqual } from '@/lib/accountsDecimal'
import { getErrorMessage } from '@/lib/errors'
import { useRuntimeSettings } from '@/hooks/useSettings'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import type { Payment } from '@/types/accounts'
import { AccountsQueryState } from './components/AccountsQueryState'
import { ConfirmDialog } from './components/ConfirmDialog'
import { formatInvoiceNumber, formatPaymentNumber } from './invoiceFormat'
import { useAccountsAccess } from './useAccountsAccess'

const paymentMethods = ['BANK_TRANSFER', 'CASH', 'CARD', 'CHEQUE', 'OTHER']
const EMPTY_PAYMENT_FORM = { amount: '', method: 'BANK_TRANSFER', depositAccountId: '', paymentDate: '', reference: '', note: '' }
const validatePaymentDraft = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as typeof EMPTY_PAYMENT_FORM
  return ['amount', 'method', 'depositAccountId', 'paymentDate', 'reference', 'note'].every((key) => typeof candidate[key as keyof typeof candidate] === 'string') ? candidate : null
}

export function AccountsInvoiceDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { canManage } = useAccountsAccess()
  const invoiceQuery = useInvoice(id)
  const runtime = useRuntimeSettings()
  const accounts = useAccounts(undefined, canManage)

  const issueInvoice = useIssueInvoice()
  const voidInvoice = useVoidInvoice()
  const createPayment = useCreatePayment()
  const reversePayment = useReversePayment()

  const [voidOpen, setVoidOpen] = useState(false)
  const [voidReason, setVoidReason, clearVoidReason] = usePageSessionState(`invoice-void-reason:${id}`, '')
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [paymentForm, setPaymentForm, clearPaymentForm] = usePageSessionState(`invoice-payment-draft:${id}`, EMPTY_PAYMENT_FORM, true, validatePaymentDraft)
  const [reversing, setReversing] = useState<Payment | null>(null)
  const [reversalReason, setReversalReason, clearReversalReason] = usePageSessionState(`invoice-payment-reversal-reason:${reversing?.id ?? 'none'}`, '')

  const invoice = invoiceQuery.data
  // shortcut: the API only requires an ASSET account; payments should post to a cash/bank
  // account, so restrict the picker to the 1010/1020 chart convention until the API validates it.
  const depositAccounts = (accounts.data ?? []).filter(
    (account) =>
      account.type === 'ASSET' &&
      account.status === 'ACTIVE' &&
      (account.code.startsWith('101') || account.code.startsWith('102')),
  )

  const submitIssue = async () => {
    if (!invoice) return
    try {
      await issueInvoice.mutateAsync(invoice.id)
      toast.success('Invoice issued and posted to the ledger')
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'update' }))
    }
  }

  const submitVoid = async () => {
    if (!invoice) return
    try {
      const refreshed = await invoiceQuery.refetch()
      const latestInvoice = refreshed.data
      if (refreshed.isError || !latestInvoice || !canManage || latestInvoice.status === 'VOID' || latestInvoice.status === 'PAID' || !decimalsEqual(latestInvoice.paidAmount, '0')) {
        toast.error('This invoice is no longer available to void. Your reason is retained; review the latest invoice.')
        return
      }
      await voidInvoice.mutateAsync({ id: latestInvoice.id, reason: voidReason.trim() })
      toast.success('Invoice voided')
      setVoidOpen(false)
      clearVoidReason()
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'cancel' }))
    }
  }

  const submitPayment = async () => {
    if (!invoice) return
    try {
      const refreshed = await invoiceQuery.refetch()
      const latestInvoice = refreshed.data
      if (refreshed.isError || !latestInvoice || !canManage || !['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'].includes(latestInvoice.status)) {
        toast.error('This invoice is no longer available for payment. Your draft is retained; review the latest invoice.')
        return
      }
      await createPayment.mutateAsync({
        invoiceId: latestInvoice.id,
        amount: paymentForm.amount,
        method: paymentForm.method,
        depositAccountId: paymentForm.depositAccountId,
        ...(paymentForm.paymentDate ? { paymentDate: new Date(`${paymentForm.paymentDate}T12:00:00.000Z`).toISOString() } : {}),
        ...(paymentForm.reference.trim() ? { reference: paymentForm.reference.trim() } : {}),
        ...(paymentForm.note.trim() ? { note: paymentForm.note.trim() } : {}),
      })
      toast.success('Payment recorded')
      setPaymentOpen(false)
      clearPaymentForm()
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'create' }))
    }
  }

  const submitReversal = async () => {
    if (!reversing) return
    try {
      const refreshed = await invoiceQuery.refetch()
      const latestPayment = refreshed.data?.payments?.find((payment) => payment.id === reversing.id)
      if (refreshed.isError || latestPayment?.status !== 'COMPLETED') {
        toast.error('This payment is no longer available to reverse. Your reason is retained; review the latest invoice.')
        return
      }
      await reversePayment.mutateAsync({ id: latestPayment.id, reason: reversalReason.trim() })
      toast.success('Payment reversed')
      clearReversalReason()
      setReversing(null)
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'cancel' }))
    }
  }

  if (invoiceQuery.isLoading || invoiceQuery.error) {
    return (
      <div>
        <PageHeader title="Invoice" subtitle="Invoice detail" />
        <AccountsQueryState isLoading={invoiceQuery.isLoading} error={invoiceQuery.error} onRetry={() => void invoiceQuery.refetch()} />
      </div>
    )
  }

  if (!invoice) return null

  const payments = invoice.payments ?? []
  const currencyMatchesLedger = invoice.currency === runtime.data?.ledgerCurrency
  const canIssue = canManage && invoice.status === 'DRAFT' && currencyMatchesLedger
  // The API rejects voiding invoices that already received payments.
  const canVoid =
    canManage &&
    invoice.status !== 'VOID' &&
    invoice.status !== 'PAID' &&
    decimalsEqual(invoice.paidAmount, '0')
  const canPay = canManage && (invoice.status === 'ISSUED' || invoice.status === 'PARTIALLY_PAID' || invoice.status === 'OVERDUE')
  const paymentAmountValid = isValidAmount(paymentForm.amount, false) && paymentForm.depositAccountId.length > 0

  return (
    <div>
      <PageHeader
        title={formatInvoiceNumber(invoice)}
        subtitle={`Customer ${invoice.customerId}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="secondary">
              <Link to="/accounts/invoices">Back to invoices</Link>
            </Button>
            {canIssue ? (
              <Button type="button" onClick={() => void submitIssue()} disabled={issueInvoice.isPending}>
                {issueInvoice.isPending ? 'Issuing…' : 'Issue invoice'}
              </Button>
            ) : null}
            {canPay ? (
              <Button type="button" onClick={() => setPaymentOpen(true)}>Record payment</Button>
            ) : null}
            {canVoid ? (
              <Button type="button" variant="destructive" onClick={() => setVoidOpen(true)}>Void</Button>
            ) : null}
          </div>
        }
      />

      {!currencyMatchesLedger && invoice.status === 'DRAFT' ? <p role="status" className="mb-4 rounded-lg border border-warning bg-pending-bg p-3 text-sm">This {invoice.currency} draft cannot be issued into the {runtime.data?.ledgerCurrency} ledger. Currency conversion is not supported. Create a new draft using the ledger currency.</p> : null}
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader><CardTitle>Invoice lines</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Unit price</TableHead>
                  <TableHead className="text-right">Tax %</TableHead>
                  <TableHead className="text-right">Line total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoice.items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>{item.description}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatDecimal(item.quantity, 4)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatDecimal(item.unitPrice)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatDecimal(item.taxRate, 2)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatDecimal(item.lineTotal)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Summary</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Status"><StatusBadge status={invoice.status} /></Row>
            <Row label="Issued">{invoice.issueDate ? new Date(invoice.issueDate).toLocaleDateString() : '—'}</Row>
            <Row label="Due">{invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString() : '—'}</Row>
            <Row label="Subtotal">{formatDecimal(invoice.subtotal)}</Row>
            <Row label="Tax">{formatDecimal(invoice.taxAmount)}</Row>
            <Row label="Discount">{formatDecimal(invoice.discount)}</Row>
            <Row label="Total"><strong className="tabular-nums">{formatDecimal(invoice.totalAmount)} {invoice.currency}</strong></Row>
            <Row label="Paid">{formatDecimal(invoice.paidAmount)}</Row>
            <Row label="Balance">{formatDecimal(invoice.balanceDue)}</Row>
            {invoice.voidReason ? <Row label="Void reason">{invoice.voidReason}</Row> : null}
            {invoice.notes ? <Row label="Notes">{invoice.notes}</Row> : null}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader><CardTitle>Payments</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Payment</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Method</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.length > 0 ? (
                payments.map((payment) => (
                  <TableRow key={payment.id}>
                    <TableCell className="font-mono text-xs">{formatPaymentNumber(payment)}</TableCell>
                    <TableCell>{new Date(payment.paymentDate).toLocaleDateString()}</TableCell>
                    <TableCell className="text-xs">{payment.method}</TableCell>
                    <TableCell>{payment.reference ?? '—'}</TableCell>
                    <TableCell><StatusBadge status={payment.status} /></TableCell>
                    <TableCell className="text-right tabular-nums">{formatDecimal(payment.amount)}</TableCell>
                    <TableCell className="text-right">
                      {canManage && payment.status === 'COMPLETED' ? (
                        <Button type="button" variant="ghost" size="sm" className="text-error" onClick={() => setReversing(payment)}>
                          Reverse
                        </Button>
                      ) : payment.status === 'REVERSED' ? (
                        <span className="text-xs text-text-muted">{payment.reversalReason ?? 'Reversed'}</span>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center text-sm text-text-secondary">No payments recorded.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={voidOpen}
        onOpenChange={(open) => { setVoidOpen(open); if (!open) clearVoidReason() }}
        title="Void this invoice?"
        description="A reversing entry will be posted. Invoices with payments cannot be voided."
        confirmLabel="Void invoice"
        isPending={voidInvoice.isPending}
        onConfirm={() => void submitVoid()}
      >
        <label className="grid gap-1 text-sm">
          <span className="font-medium text-text-primary">Reason</span>
          <Input value={voidReason} onChange={(event) => setVoidReason(event.target.value)} placeholder="Why is this invoice being voided?" />
        </label>
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(reversing)}
        onOpenChange={(open) => { if (!open) { clearReversalReason(); setReversing(null) } }}
        title="Reverse this payment?"
        description="The payment stays on record and a reversing journal entry restores the invoice balance."
        confirmLabel="Reverse payment"
        isPending={reversePayment.isPending}
        onConfirm={() => void submitReversal()}
      >
        <label className="grid gap-1 text-sm">
          <span className="font-medium text-text-primary">Reason</span>
          <Input value={reversalReason} onChange={(event) => setReversalReason(event.target.value)} placeholder="Why is this payment being reversed?" />
        </label>
      </ConfirmDialog>

      {paymentOpen ? (
        <ConfirmDialog
          open={paymentOpen}
          onOpenChange={(open) => { setPaymentOpen(open); if (!open) clearPaymentForm() }}
          title="Record payment"
          description={`Outstanding balance: ${formatDecimal(invoice.balanceDue)} ${invoice.currency}`}
          confirmLabel="Record payment"
          confirmVariant="default"
          isPending={createPayment.isPending}
          onConfirm={() => void submitPayment()}
        >
          <div className="grid gap-3">
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Amount</span>
              <Input inputMode="decimal" value={paymentForm.amount} onChange={(event) => setPaymentForm({ ...paymentForm, amount: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Method</span>
              <select
                className="h-9 rounded-lg border border-border bg-background px-3 text-sm"
                value={paymentForm.method}
                onChange={(event) => setPaymentForm({ ...paymentForm, method: event.target.value })}
              >
                {paymentMethods.map((method) => <option key={method} value={method}>{method.replace(/_/g, ' ')}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Deposit account (cash/bank)</span>
              <select
                className="h-9 rounded-lg border border-border bg-background px-3 text-sm"
                value={paymentForm.depositAccountId}
                onChange={(event) => setPaymentForm({ ...paymentForm, depositAccountId: event.target.value })}
              >
                <option value="">Select account…</option>
                {depositAccounts.map((account) => (
                  <option key={account.id} value={account.id}>{account.code} — {account.name}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Payment date (optional)</span>
              <Input type="date" value={paymentForm.paymentDate} onChange={(event) => setPaymentForm({ ...paymentForm, paymentDate: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Reference (optional)</span>
              <Input value={paymentForm.reference} onChange={(event) => setPaymentForm({ ...paymentForm, reference: event.target.value })} />
            </label>
            {!paymentAmountValid ? <p className="text-xs text-text-muted">Enter a positive amount and choose a deposit account.</p> : null}
          </div>
        </ConfirmDialog>
      ) : null}
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-text-secondary">{label}</span>
      <span className="text-right text-text-primary">{children}</span>
    </div>
  )
}
