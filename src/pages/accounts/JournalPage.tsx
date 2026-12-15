import { useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import { PageHeader } from '@/components/layout/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  useCreateJournalEntry,
  useJournalEntries,
  useJournalEntry,
  useReverseJournalEntry,
  useAccounts,
} from '@/hooks/useAccounts'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { decimalsEqual, formatDecimal, isValidAmount, parseDecimalScaled, sumDecimals } from '@/lib/accountsDecimal'
import { getErrorMessage } from '@/lib/errors'
import type { Account } from '@/types/accounts'
import { AccountsQueryState } from './components/AccountsQueryState'
import { ConfirmDialog } from './components/ConfirmDialog'
import { useAccountsAccess } from './useAccountsAccess'

interface DraftLine {
  accountId: string
  description: string
  debit: string
  credit: string
}

const emptyLine = (): DraftLine => ({ accountId: '', description: '', debit: '', credit: '' })
const PAGE_SIZE = 20
const EMPTY_JOURNAL_COMPOSER = { entryDate: '', description: '', lines: [emptyLine(), emptyLine()] }
const validateJournalComposer = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as typeof EMPTY_JOURNAL_COMPOSER
  return typeof candidate.entryDate === 'string' && typeof candidate.description === 'string' && Array.isArray(candidate.lines) && candidate.lines.length >= 2 && candidate.lines.every((line) => line && ['accountId', 'description', 'debit', 'credit'].every((key) => typeof line[key as keyof DraftLine] === 'string')) ? candidate : null
}
const validateJournalBrowse = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as { offset?: unknown; sourceType?: unknown; from?: unknown; to?: unknown }
  return Number.isSafeInteger(candidate.offset) && Number(candidate.offset) >= 0 && ['sourceType', 'from', 'to'].every((key) => typeof candidate[key as keyof typeof candidate] === 'string') ? candidate as { offset: number; sourceType: string; from: string; to: string } : null
}

export function AccountsJournalPage() {
  const { canManage } = useAccountsAccess()
  const [browse, setBrowse] = usePageSessionState('accounts-journal-browse', { offset: 0, sourceType: '', from: '', to: '' }, true, validateJournalBrowse)
  const { offset, sourceType, from, to } = browse
  const range = { from, to }
  const [composerOpen, setComposerOpen] = useState(false)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [reversalTarget, setReversalTarget] = useState<string | null>(null)
  const [reversalReason, setReversalReason, clearReversalReason] = usePageSessionState(`journal-reversal-reason:${reversalTarget ?? 'none'}`, '')

  const [composer, setComposer, clearComposer] = usePageSessionState('journal-entry-draft', EMPTY_JOURNAL_COMPOSER, true, validateJournalComposer)
  const { entryDate, description, lines } = composer
  const setRange = (next: typeof range) => setBrowse((current) => ({ ...current, ...next, offset: 0 }))
  const setOffset = (offset: number) => setBrowse((current) => ({ ...current, offset }))
  const setSourceType = (sourceType: string) => setBrowse((current) => ({ ...current, sourceType, offset: 0 }))
  const setEntryDate = (entryDate: string) => setComposer((current) => ({ ...current, entryDate }))
  const setDescription = (description: string) => setComposer((current) => ({ ...current, description }))
  const setLines = (lines: DraftLine[]) => setComposer((current) => ({ ...current, lines }))

  const accountsQuery = useAccounts(undefined, composerOpen)
  const journal = useJournalEntries(
    {
      limit: PAGE_SIZE,
      offset,
      ...(sourceType ? { sourceType } : {}),
      ...(range.from ? { from: new Date(`${range.from}T00:00:00.000Z`).toISOString() } : {}),
      ...(range.to ? { to: new Date(`${range.to}T23:59:59.999Z`).toISOString() } : {}),
    },
    true,
  )
  const detail = useJournalEntry(detailId ?? undefined)
  const createEntry = useCreateJournalEntry()
  const reverseEntry = useReverseJournalEntry()

  const postableAccounts = useMemo(
    () => (accountsQuery.data ?? []).filter((account) => account.status === 'ACTIVE' && account.depth >= 0),
    [accountsQuery.data],
  )

  const totalDebit = sumDecimals(lines.map((line) => (line.debit ? line.debit : '0')))
  const totalCredit = sumDecimals(lines.map((line) => (line.credit ? line.credit : '0')))
  const difference = sumDecimals([totalDebit, `-${totalCredit}`])
  const differenceIsZero = useMemo(() => decimalsEqual(totalDebit, totalCredit), [totalDebit, totalCredit])

  const activeLines = lines.filter((line) => line.accountId && (line.debit || line.credit))
  const lineErrors = lines.map((line) => {
    if (!line.accountId) return 'Select an account'
    if (line.debit && line.credit) return 'Enter either debit or credit, not both'
    if (line.debit && !isValidAmount(line.debit)) return 'Debit must be a non-negative amount with up to 4 decimals'
    if (line.credit && !isValidAmount(line.credit)) return 'Credit must be a non-negative amount with up to 4 decimals'
    if (!line.debit && !line.credit) return 'Enter a debit or credit amount'
    return null
  })

  const canSubmit =
    canManage &&
    activeLines.length >= 2 &&
    lineErrors.every((error) => error === null) &&
    differenceIsZero &&
    parseDecimalScaled(totalDebit) !== null &&
    (parseDecimalScaled(totalDebit) ?? 0n) > 0n

  const resetComposer = () => clearComposer()

  const submitComposer = async () => {
    try {
      await createEntry.mutateAsync({
        ...(entryDate ? { entryDate: new Date(`${entryDate}T12:00:00.000Z`).toISOString() } : {}),
        ...(description.trim() ? { description: description.trim() } : {}),
        lines: activeLines.map((line) => ({
          accountId: line.accountId,
          ...(line.debit ? { debit: line.debit } : {}),
          ...(line.credit ? { credit: line.credit } : {}),
          ...(line.description.trim() ? { description: line.description.trim() } : {}),
        })),
      })
      toast.success('Journal entry posted')
      setComposerOpen(false)
      resetComposer()
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'create' }))
    }
  }

  const submitReversal = async () => {
    if (!reversalTarget) return
    try {
      const refreshed = await journal.refetch()
      const latestEntry = refreshed.data?.data.find((entry) => entry.id === reversalTarget)
      if (refreshed.isError || !latestEntry || latestEntry.status !== 'POSTED' || latestEntry.reversalOfId) {
        toast.error('This journal entry is no longer available to reverse. Your reason is retained; review the latest entry.')
        return
      }
      await reverseEntry.mutateAsync({ id: reversalTarget, reason: reversalReason.trim() })
      toast.success('Reversing entry posted')
      clearReversalReason()
      setReversalTarget(null)
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'update' }))
    }
  }

  const total = journal.data?.pagination.total ?? 0
  const hasNext = offset + PAGE_SIZE < total

  return (
    <div>
      <PageHeader
        title="Journal Entries"
        subtitle="Posted, balanced entries. Corrections are made with reversing entries."
        action={
          canManage ? (
            <Button type="button" onClick={() => setComposerOpen(true)}>
              <Plus className="size-4" /> New journal entry
            </Button>
          ) : null
        }
      />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          <span className="text-text-secondary">From</span>
          <Input type="date" value={range.from} onChange={(event) => { setRange({ ...range, from: event.target.value }); setOffset(0) }} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-text-secondary">To</span>
          <Input type="date" value={range.to} onChange={(event) => { setRange({ ...range, to: event.target.value }); setOffset(0) }} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-text-secondary">Source</span>
          <select
            className="h-9 rounded-lg border border-border bg-background px-3 text-sm"
            value={sourceType}
            onChange={(event) => { setSourceType(event.target.value); setOffset(0) }}
          >
            <option value="">All sources</option>
            <option value="MANUAL">Manual</option>
            <option value="ORDER_COGS">Order COGS</option>
            <option value="INVOICE_ISSUE">Invoice issue</option>
            <option value="PAYMENT_CREATE">Payment</option>
            <option value="PAYMENT_REVERSE">Payment reversal</option>
          </select>
        </label>
      </div>

      <AccountsQueryState isLoading={journal.isLoading} error={journal.error} onRetry={() => void journal.refetch()} />

      {!journal.isLoading && !journal.error ? (
        <>
          <div className="overflow-hidden rounded-xl border border-border bg-surface-raised">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead className="text-right">Debit</TableHead>
                  <TableHead className="text-right">Credit</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {journal.data && journal.data.data.length > 0 ? (
                  journal.data.data.map((entry) => {
                    const reversed = Boolean(entry.reversalOfId)
                    return (
                      <TableRow key={entry.id}>
                        <TableCell>{new Date(entry.entryDate).toLocaleDateString()}</TableCell>
                        <TableCell className="font-mono text-xs">
                          JE-{String(entry.publicId).padStart(6, '0')}
                          {reversed ? <Badge variant="secondary" className="ml-2">reversal</Badge> : null}
                        </TableCell>
                        <TableCell className="max-w-[24rem] truncate">{entry.description ?? '—'}</TableCell>
                        <TableCell className="text-xs text-text-secondary">{entry.sourceType ?? '—'}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatDecimal(sumDecimals(entry.lines.map((line) => line.debit)))}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatDecimal(sumDecimals(entry.lines.map((line) => line.credit)))}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button type="button" variant="ghost" size="sm" onClick={() => setDetailId(entry.id)}>
                              View
                            </Button>
                            {canManage && !reversed ? (
                              <Button type="button" variant="ghost" size="sm" className="text-error" onClick={() => setReversalTarget(entry.id)}>
                                Reverse
                              </Button>
                            ) : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })
                ) : (
                  <TableRow>
                    <TableCell colSpan={7} className="py-10 text-center text-sm text-text-secondary">
                      No journal entries in this period.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          <div className="mt-3 flex items-center justify-between text-sm text-text-secondary">
            <span>{total} entries</span>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
                Previous
              </Button>
              <Button type="button" variant="secondary" size="sm" disabled={!hasNext} onClick={() => setOffset(offset + PAGE_SIZE)}>
                Next
              </Button>
            </div>
          </div>
        </>
      ) : null}

      {/* Composer */}
      <Dialog open={composerOpen} onOpenChange={(open) => { setComposerOpen(open); if (!open) resetComposer() }}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>New journal entry</DialogTitle>
            <DialogDescription>Debits must equal credits before the entry can be posted.</DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Entry date</span>
              <Input type="date" value={entryDate} onChange={(event) => setEntryDate(event.target.value)} aria-label="Entry date" />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-text-primary">Description</span>
              <Input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What is this entry for?" />
            </label>
          </div>

          <div className="mt-2 space-y-2">
            {lines.map((line, index) => (
              <div key={index} className="grid gap-2 rounded-lg border border-border p-2 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1.4fr)_110px_110px_auto]">
                <select
                  aria-label={`Line ${index + 1} account`}
                  className="h-9 rounded-lg border border-border bg-background px-2 text-sm"
                  value={line.accountId}
                  onChange={(event) => {
                    const next = [...lines]
                    next[index] = { ...next[index], accountId: event.target.value }
                    setLines(next)
                  }}
                >
                  <option value="">Select account…</option>
                  {postableAccounts.map((account: Account) => (
                    <option key={account.id} value={account.id}>{account.code} — {account.name}</option>
                  ))}
                </select>
                <Input
                  aria-label={`Line ${index + 1} description`}
                  placeholder="Line description"
                  value={line.description}
                  onChange={(event) => {
                    const next = [...lines]
                    next[index] = { ...next[index], description: event.target.value }
                    setLines(next)
                  }}
                />
                <Input
                  aria-label={`Line ${index + 1} debit`}
                  inputMode="decimal"
                  placeholder="Debit"
                  value={line.debit}
                  onChange={(event) => {
                    const next = [...lines]
                    next[index] = { ...next[index], debit: event.target.value, credit: '' }
                    setLines(next)
                  }}
                />
                <Input
                  aria-label={`Line ${index + 1} credit`}
                  inputMode="decimal"
                  placeholder="Credit"
                  value={line.credit}
                  onChange={(event) => {
                    const next = [...lines]
                    next[index] = { ...next[index], credit: event.target.value, debit: '' }
                    setLines(next)
                  }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove line ${index + 1}`}
                  disabled={lines.length <= 2}
                  onClick={() => setLines(lines.filter((_, lineIndex) => lineIndex !== index))}
                >
                  <Trash2 className="size-4" />
                </Button>
                {lineErrors[index] && (line.accountId || line.debit || line.credit) ? (
                  <p className="text-xs text-rejected-text sm:col-span-5" role="alert">{lineErrors[index]}</p>
                ) : null}
              </div>
            ))}
            <Button type="button" variant="secondary" size="sm" onClick={() => setLines([...lines, emptyLine()])}>
              <Plus className="size-4" /> Add line
            </Button>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-end gap-4 rounded-lg bg-surface px-3 py-2 text-sm">
            <span>Debit: <strong className="tabular-nums">{formatDecimal(totalDebit)}</strong></span>
            <span>Credit: <strong className="tabular-nums">{formatDecimal(totalCredit)}</strong></span>
            <span className={differenceIsZero ? 'text-approved-text' : 'text-rejected-text'}>
              Difference: <strong className="tabular-nums">{formatDecimal(difference)}</strong>
            </span>
          </div>

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setComposerOpen(false)} disabled={createEntry.isPending}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void submitComposer()} disabled={!canSubmit || createEntry.isPending}>
              {createEntry.isPending ? 'Posting…' : 'Post entry'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Detail */}
      <Dialog open={Boolean(detailId)} onOpenChange={(open) => !open && setDetailId(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {detail.data ? `JE-${String(detail.data.publicId).padStart(6, '0')}` : 'Journal entry'}
            </DialogTitle>
            <DialogDescription>{detail.data?.description ?? 'Entry detail'}</DialogDescription>
          </DialogHeader>
          {detail.isLoading ? <p className="text-sm text-text-secondary">Loading entry…</p> : null}
          {detail.data ? (
            <div className="space-y-3">
              <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <Detail label="Date" value={new Date(detail.data.entryDate).toLocaleDateString()} />
                <Detail label="Source" value={detail.data.sourceType ?? '—'} />
                <Detail label="Status" value={detail.data.status} />
                <Detail label="Actor" value={detail.data.actorId} />
              </dl>
              <div className="overflow-hidden rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Account</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead className="text-right">Debit</TableHead>
                      <TableHead className="text-right">Credit</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {detail.data.lines.map((line) => (
                      <TableRow key={line.id}>
                        <TableCell className="font-mono text-xs">{line.account ? `${line.account.code} — ${line.account.name}` : line.accountId}</TableCell>
                        <TableCell>{line.description ?? '—'}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatDecimal(line.debit)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatDecimal(line.credit)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(reversalTarget)}
        onOpenChange={(open) => { if (!open) { clearReversalReason(); setReversalTarget(null) } }}
        title="Reverse journal entry"
        description="A new equal-and-opposite entry will be posted. The original entry stays in the ledger."
        confirmLabel="Post reversal"
        isPending={reverseEntry.isPending}
        onConfirm={() => void submitReversal()}
      >
        <label className="grid gap-1 text-sm">
          <span className="font-medium text-text-primary">Reason</span>
          <Input value={reversalReason} onChange={(event) => setReversalReason(event.target.value)} placeholder="Why is this entry being reversed?" />
        </label>
      </ConfirmDialog>
    </div>
  )
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-text-muted">{label}</dt>
      <dd className="text-text-primary">{value}</dd>
    </div>
  )
}
