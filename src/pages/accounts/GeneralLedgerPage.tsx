import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAccounts, useLedger } from '@/hooks/useAccounts'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { formatDecimal } from '@/lib/accountsDecimal'
import { AccountsQueryState } from './components/AccountsQueryState'

const EMPTY_LEDGER_FILTERS = { accountId: '', from: '', to: '', projectId: '' }
const validateLedgerBrowse = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as { filters?: typeof EMPTY_LEDGER_FILTERS; applied?: typeof EMPTY_LEDGER_FILTERS }
  const valid = (filters: unknown): filters is typeof EMPTY_LEDGER_FILTERS => Boolean(filters && typeof filters === 'object' && ['accountId', 'from', 'to', 'projectId'].every((key) => typeof (filters as Record<string, unknown>)[key] === 'string'))
  return valid(candidate.filters) && valid(candidate.applied) ? candidate as { filters: typeof EMPTY_LEDGER_FILTERS; applied: typeof EMPTY_LEDGER_FILTERS } : null
}

export function AccountsGeneralLedgerPage() {
  const [browse, setBrowse] = usePageSessionState('accounts-ledger-browse', { filters: EMPTY_LEDGER_FILTERS, applied: EMPTY_LEDGER_FILTERS }, true, validateLedgerBrowse)
  const { filters, applied } = browse
  const accounts = useAccounts()

  const ledger = useLedger({
    ...(applied.accountId ? { accountId: applied.accountId } : {}),
    ...(applied.projectId ? { projectId: applied.projectId } : {}),
    ...(applied.from ? { from: new Date(`${applied.from}T00:00:00.000Z`).toISOString() } : {}),
    ...(applied.to ? { to: new Date(`${applied.to}T23:59:59.999Z`).toISOString() } : {}),
  })

  const rows = ledger.data ?? []

  return (
    <div>
      <PageHeader title="General Ledger" subtitle="Posted journal lines with a running balance." />

      <section className="mb-4 flex flex-wrap items-end gap-3" aria-label="Ledger filters">
        <label className="grid gap-1 text-sm">
          <span className="text-text-secondary">Account</span>
          <select
            className="h-9 min-w-[16rem] rounded-lg border border-border bg-background px-3 text-sm"
            value={filters.accountId}
            onChange={(event) => setBrowse((current) => ({ ...current, filters: { ...current.filters, accountId: event.target.value } }))}
          >
            <option value="">All accounts</option>
            {(accounts.data ?? []).map((account) => (
              <option key={account.id} value={account.id}>{account.code} — {account.name}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-text-secondary">From</span>
          <Input type="date" value={filters.from} onChange={(event) => setBrowse((current) => ({ ...current, filters: { ...current.filters, from: event.target.value } }))} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-text-secondary">To</span>
          <Input type="date" value={filters.to} onChange={(event) => setBrowse((current) => ({ ...current, filters: { ...current.filters, to: event.target.value } }))} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-text-secondary">Project ID (optional)</span>
          <Input value={filters.projectId} onChange={(event) => setBrowse((current) => ({ ...current, filters: { ...current.filters, projectId: event.target.value } }))} placeholder="Project reference" />
        </label>
        <div className="flex gap-2">
          <Button type="button" onClick={() => setBrowse((current) => ({ ...current, applied: current.filters }))}>Apply</Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              const cleared = { accountId: '', from: '', to: '', projectId: '' }
              setBrowse({ filters: cleared, applied: cleared })
            }}
          >
            Clear
          </Button>
        </div>
      </section>

      <AccountsQueryState isLoading={ledger.isLoading} error={ledger.error} onRetry={() => void ledger.refetch()} />

      {!ledger.isLoading && !ledger.error ? (
        <div className="overflow-hidden rounded-xl border border-border bg-surface-raised">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead>Account</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="text-right">Debit</TableHead>
                <TableHead className="text-right">Credit</TableHead>
                <TableHead className="text-right">Balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length > 0 ? (
                rows.map((row, index) => (
                  <TableRow key={`${row.entryId}-${index}`}>
                    <TableCell>{new Date(row.entryDate).toLocaleDateString()}</TableCell>
                    <TableCell className="font-mono text-xs">{row.postingKey.split(':')[0].replace(/_/g, ' ')}</TableCell>
                    <TableCell className="font-mono text-xs">{row.account.code} — {row.account.name}</TableCell>
                    <TableCell className="max-w-[20rem] truncate">{row.description ?? '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatDecimal(row.debit)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatDecimal(row.credit)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatDecimal(row.runningBalance)}</TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-sm text-text-secondary">
                    No ledger lines match these filters.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      ) : null}

      {rows.length > 0 ? (
        <p className="mt-3 text-xs text-text-muted">
          Showing {rows.length} posted lines. Filter by a single account for a meaningful running balance.
        </p>
      ) : null}
    </div>
  )
}
