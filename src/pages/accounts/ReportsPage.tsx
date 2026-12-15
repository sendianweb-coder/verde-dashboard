import { useMemo } from 'react'

import { PageHeader } from '@/components/layout/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useProfitAndLoss, useTrialBalance } from '@/hooks/useAccounts'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { useRuntimeSettings } from '@/hooks/useSettings'
import { accountingDateRange } from '@/lib/accountingDates'
import { decimalsEqual, formatDecimal } from '@/lib/accountsDecimal'
import { AccountsQueryState } from './components/AccountsQueryState'

const toDateInput = (date: Date) => date.toISOString().slice(0, 10)
const startOfMonth = (date: Date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1))
const endOfDay = (date: Date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999))

type ReportTab = 'profit-and-loss' | 'trial-balance'

const DEFAULT_REPORTS_BROWSE = { tab: 'profit-and-loss' as ReportTab, from: '', to: '', projectId: '' }
const validateReportsBrowse = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as typeof DEFAULT_REPORTS_BROWSE
  return (candidate.tab === 'profit-and-loss' || candidate.tab === 'trial-balance') && typeof candidate.from === 'string' && typeof candidate.to === 'string' && typeof candidate.projectId === 'string' ? candidate : null
}

export function AccountsReportsPage() {
  const today = useMemo(() => endOfDay(new Date()), [])
  const initialBrowse = useMemo(() => ({ ...DEFAULT_REPORTS_BROWSE, from: toDateInput(startOfMonth(today)), to: toDateInput(today) }), [today])
  const [browse, setBrowse] = usePageSessionState('accounts-reports-browse', initialBrowse, true, validateReportsBrowse)
  const { tab, from, to, projectId } = browse
  const runtime = useRuntimeSettings()
  const timezone = runtime.data?.accounting?.timezone ?? 'UTC'

  const range = useMemo(() => {
    try { return { ...accountingDateRange(from, to, timezone), ...(projectId.trim() ? { projectId: projectId.trim() } : {}) } }
    catch { return null }
  }, [from, to, timezone, projectId])

  const profitAndLoss = useProfitAndLoss(range ?? undefined, tab === 'profit-and-loss' && Boolean(range))
  const trialBalance = useTrialBalance(range ? { asOf: range.to } : undefined, tab === 'trial-balance' && Boolean(range))

  const activeQuery = tab === 'profit-and-loss' ? profitAndLoss : trialBalance
  const balanced = trialBalance.data ? decimalsEqual(trialBalance.data.totalDebit, trialBalance.data.totalCredit) : null

  return (
    <div>
      <PageHeader title="Reports" subtitle={`Ledger currency: ${runtime.data?.ledgerCurrency ?? '—'} · Date boundaries: ${timezone}. Changing the timezone can change which entries fall into a selected day.`} />
      {!range ? <p role="alert" className="mb-4 text-sm text-destructive">Choose valid start and end dates, with the end date on or after the start.</p> : null}

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex rounded-lg border border-border bg-surface-raised p-1" role="tablist" aria-label="Report type">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'profit-and-loss'}
            onClick={() => setBrowse((current) => ({ ...current, tab: 'profit-and-loss' }))}
            className={`rounded-md px-3 py-1.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${tab === 'profit-and-loss' ? 'bg-brand-600 text-text-inverse' : 'text-text-secondary hover:text-text-primary'}`}
          >
            Profit &amp; Loss
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'trial-balance'}
            onClick={() => setBrowse((current) => ({ ...current, tab: 'trial-balance' }))}
            className={`rounded-md px-3 py-1.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${tab === 'trial-balance' ? 'bg-brand-600 text-text-inverse' : 'text-text-secondary hover:text-text-primary'}`}
          >
            Trial Balance
          </button>
        </div>

        <label className="grid gap-1 text-sm">
          <span className="text-text-secondary">From</span>
          <Input type="date" value={from} onChange={(event) => setBrowse((current) => ({ ...current, from: event.target.value }))} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-text-secondary">To</span>
          <Input type="date" value={to} onChange={(event) => setBrowse((current) => ({ ...current, to: event.target.value }))} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-text-secondary">Project (optional)</span>
          <Input value={projectId} onChange={(event) => setBrowse((current) => ({ ...current, projectId: event.target.value }))} placeholder="Project reference" />
        </label>
        <Button type="button" variant="secondary" disabled={!range} onClick={() => void activeQuery.refetch()}>Refresh</Button>
      </div>

      <AccountsQueryState isLoading={activeQuery.isLoading} error={activeQuery.error} onRetry={() => void activeQuery.refetch()} />

      {range && !activeQuery.isLoading && !activeQuery.error && tab === 'profit-and-loss' && profitAndLoss.data ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Revenue</CardTitle></CardHeader>
            <CardContent>
              {profitAndLoss.data.revenue.length > 0 ? (
                <dl className="space-y-2 text-sm">
                  {profitAndLoss.data.revenue.map((line) => (
                    <div key={line.accountId} className="flex justify-between gap-3">
                      <dt className="text-text-secondary">{line.code} — {line.name}</dt>
                      <dd className="tabular-nums text-text-primary">{formatDecimal(line.amount)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3 border-t border-border pt-2 font-medium">
                    <dt>Total revenue</dt>
                    <dd className="tabular-nums">{formatDecimal(profitAndLoss.data.totalRevenue)}</dd>
                  </div>
                </dl>
              ) : (
                <p className="py-6 text-center text-sm text-text-secondary">No revenue in this period.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Expenses</CardTitle></CardHeader>
            <CardContent>
              {profitAndLoss.data.expenses.length > 0 ? (
                <dl className="space-y-2 text-sm">
                  {profitAndLoss.data.expenses.map((line) => (
                    <div key={line.accountId} className="flex justify-between gap-3">
                      <dt className="text-text-secondary">{line.code} — {line.name}</dt>
                      <dd className="tabular-nums text-text-primary">{formatDecimal(line.amount)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3 border-t border-border pt-2 font-medium">
                    <dt>Total expenses</dt>
                    <dd className="tabular-nums">{formatDecimal(profitAndLoss.data.totalExpenses)}</dd>
                  </div>
                  <div className="flex justify-between gap-3 border-t border-border pt-2 text-base font-semibold">
                    <dt>Net profit</dt>
                    <dd className="tabular-nums">{formatDecimal(profitAndLoss.data.netProfit)}</dd>
                  </div>
                </dl>
              ) : (
                <p className="py-6 text-center text-sm text-text-secondary">No expenses in this period.</p>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {range && !activeQuery.isLoading && !activeQuery.error && tab === 'trial-balance' && trialBalance.data ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-text-secondary">Balanced:</span>
            {balanced ? <Badge>Yes</Badge> : <Badge variant="destructive">No — investigate</Badge>}
          </div>

          <div className="overflow-hidden rounded-xl border border-border bg-surface-raised">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Debit</TableHead>
                  <TableHead className="text-right">Credit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {trialBalance.data.rows.length > 0 ? (
                  trialBalance.data.rows.map((row) => (
                    <TableRow key={row.accountId}>
                      <TableCell className="font-mono text-xs">{row.code}</TableCell>
                      <TableCell>{row.name}</TableCell>
                      <TableCell className="text-xs text-text-secondary">{row.type}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatDecimal(row.balanceDebit)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatDecimal(row.balanceCredit)}</TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={5} className="py-10 text-center text-sm text-text-secondary">No posted activity as of this date.</TableCell>
                  </TableRow>
                )}
                <TableRow className="font-semibold">
                  <TableCell colSpan={3}>Totals</TableCell>
                  <TableCell className="text-right tabular-nums">{formatDecimal(trialBalance.data.totalDebit)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatDecimal(trialBalance.data.totalCredit)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </div>
      ) : null}
    </div>
  )
}
