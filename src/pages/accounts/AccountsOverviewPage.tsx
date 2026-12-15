import { useMemo } from 'react'
import { Link } from 'react-router-dom'

import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useJournalEntries, useProfitAndLoss, useTrialBalance } from '@/hooks/useAccounts'
import { formatDecimal, sumDecimals } from '@/lib/accountsDecimal'
import { AccountsQueryState } from './components/AccountsQueryState'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { useAccountsAccess } from './useAccountsAccess'

const toDateInput = (date: Date) => date.toISOString().slice(0, 10)
const startOfMonth = (date: Date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1))
const endOfDay = (date: Date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999))
const validateDateInput = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null

export function AccountsOverviewPage() {
  const { canManage } = useAccountsAccess()
  const [asOf, setAsOf] = usePageSessionState('accounts-overview-date', toDateInput(new Date()), true, validateDateInput)

  const asOfDate = useMemo(() => endOfDay(new Date(`${asOf}T00:00:00.000Z`)), [asOf])
  const periodStart = useMemo(() => startOfMonth(asOfDate), [asOfDate])

  const trialBalance = useTrialBalance({ asOf: asOfDate.toISOString() }, canManage)
  const profitAndLoss = useProfitAndLoss({ from: periodStart.toISOString(), to: asOfDate.toISOString() }, canManage)
  const journal = useJournalEntries({ limit: 5, offset: 0 }, canManage)

  const receivable = trialBalance.data?.rows.find((row) => row.code === '1200')
  const inventory = trialBalance.data?.rows.find((row) => row.code === '1300')
  const balance = (debit?: string, credit?: string) => formatDecimal(debit && Number(debit) !== 0 ? debit : `-${credit ?? '0'}`)

  const isLoading = canManage && (trialBalance.isLoading || profitAndLoss.isLoading || journal.isLoading)
  const error = canManage ? (trialBalance.error ?? profitAndLoss.error ?? journal.error) : null

  return (
    <div>
      <PageHeader
        title="Accounts"
        subtitle="Financial position and activity derived from posted journal entries."
        action={
          <label className="flex items-center gap-2 text-sm text-text-secondary">
            As of
            <Input type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)} className="w-40" aria-label="Report as-of date" />
          </label>
        }
      />

      <AccountsQueryState
        isLoading={isLoading}
        error={error}
        onRetry={() => {
          void trialBalance.refetch()
          void profitAndLoss.refetch()
          void journal.refetch()
        }}
      />

      {!canManage ? (
        <Card>
          <CardHeader>
            <CardTitle>Read-only access</CardTitle>
            <CardDescription>
              Store Keeper accounts the ledger and invoices without changing financial records. Use the links below.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            <QuickLink to="/accounts/ledger" label="General Ledger" hint="Inspect posted lines" />
            <QuickLink to="/accounts/invoices" label="Invoices" hint="Review invoice status" />
          </CardContent>
        </Card>
      ) : null}

      {canManage && !isLoading && !error ? (
        <div className="space-y-5">
          <section aria-label="Key figures" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Figure label="Accounts receivable" value={receivable ? balance(receivable.balanceDebit, receivable.balanceCredit) : '—'} />
            <Figure label="Inventory" value={inventory ? balance(inventory.balanceDebit, inventory.balanceCredit) : '—'} />
            <Figure label="Revenue this month" value={formatDecimal(profitAndLoss.data?.totalRevenue)} />
            <Figure label="Expenses this month" value={formatDecimal(profitAndLoss.data?.totalExpenses)} />
            <Figure label="Net profit this month" value={formatDecimal(profitAndLoss.data?.netProfit)} />
          </section>

          <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle>Recent journal activity</CardTitle>
                  <CardDescription>Latest posted entries, newest first.</CardDescription>
                </div>
                <Button asChild variant="secondary" size="sm">
                  <Link to="/accounts/journal">View journal</Link>
                </Button>
              </CardHeader>
              <CardContent>
                {journal.data && journal.data.data.length > 0 ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Reference</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead className="text-right">Debit</TableHead>
                        <TableHead className="text-right">Credit</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {journal.data.data.map((entry) => (
                        <TableRow key={entry.id}>
                          <TableCell>{new Date(entry.entryDate).toLocaleDateString()}</TableCell>
                          <TableCell className="font-mono text-xs">JE-{String(entry.publicId).padStart(6, '0')}</TableCell>
                          <TableCell className="max-w-[22rem] truncate">{entry.description ?? '—'}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatDecimal(sumDecimals(entry.lines.map((line) => line.debit)))}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatDecimal(sumDecimals(entry.lines.map((line) => line.credit)))}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <p className="py-8 text-center text-sm text-text-secondary">No journal entries yet.</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Quick links</CardTitle>
                <CardDescription>Jump to an accounting workflow.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-2">
                <QuickLink to="/accounts/chart" label="Chart of Accounts" hint="Manage accounts" />
                <QuickLink to="/accounts/ledger" label="General Ledger" hint="Inspect balances" />
                <QuickLink to="/accounts/invoices" label="Invoices" hint="Issue and collect" />
                <QuickLink to="/accounts/payments" label="Payments" hint="Receipts and reversals" />
                <QuickLink to="/accounts/reports" label="Reports" hint="P&L and trial balance" />
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-text-muted">{label}</p>
        <p className="mt-1 text-xl font-semibold tabular-nums text-text-primary">{value}</p>
      </CardContent>
    </Card>
  )
}

function QuickLink({ to, label, hint }: { to: string; label: string; hint: string }) {
  return (
    <Link
      to={to}
      className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm transition-colors duration-fast hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
    >
      <span className="font-medium text-text-primary">{label}</span>
      <span className="text-xs text-text-muted">{hint}</span>
    </Link>
  )
}
