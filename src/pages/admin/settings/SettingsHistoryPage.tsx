import { usePageSessionState } from '@/hooks/usePageSessionState'
import type { ColumnDef } from '@tanstack/react-table'
import { DataTable } from '@/components/shared/DataTable'
import { Button } from '@/components/ui/button'
import { useSettingsHistory } from '@/hooks/useSettings'
import { getErrorMessage } from '@/lib/errors'
import type { SettingsHistory, SettingsSection } from '@/types/settings'

function changes(row: SettingsHistory): string[] {
  const { before = {}, after = {}, credentials = {} } = row.metadata
  return [...Object.keys(after).filter((key) => before[key] !== after[key]).map((key) => `${key}: ${String(before[key] ?? '—')} → ${String(after[key])}`), ...Object.entries(credentials).map(([key, value]) => `${key}: ${value}`)]
}
const columns: ColumnDef<SettingsHistory>[] = [
  { accessorKey: 'createdAt', header: 'When', cell: ({ row }) => <span className="text-xs tabular-nums">{new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(row.original.createdAt))}</span> },
  { accessorKey: 'actorName', header: 'Changed by' },
  { id: 'section', header: 'Section', cell: ({ row }) => row.original.metadata.section ?? 'Initial setup' },
  { id: 'changes', header: 'Changes', cell: ({ row }) => <ul className="space-y-1 whitespace-normal text-xs">{changes(row.original).length ? changes(row.original).map((text) => <li key={text}>{text}</li>) : <li>Settings imported; confidential values are hidden.</li>}</ul> },
]
const validateHistoryBrowse = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as { offset?: unknown; section?: unknown }
  const sections: Array<SettingsSection | ''> = ['', 'general', 'accounting', 'connections', 'access']
  return Number.isSafeInteger(candidate.offset) && Number(candidate.offset) >= 0 && sections.includes(candidate.section as SettingsSection | '') ? candidate as { offset: number; section: SettingsSection | '' } : null
}

export function SettingsHistoryPage() {
  const [browse, setBrowse] = usePageSessionState('settings-history-browse', { offset: 0, section: '' as SettingsSection | '' }, true, validateHistoryBrowse)
  const { offset, section } = browse
  const history = useSettingsHistory(offset, section || undefined)
  return <div className="space-y-4">
    <label className="block space-y-1 text-sm"><span>Filter by section</span><select className="block min-h-11 rounded-lg border border-border bg-background px-3" value={section} onChange={(event) => setBrowse({ section: event.target.value as SettingsSection | '', offset: 0 })}><option value="">All sections</option>{['general', 'accounting', 'connections', 'access'].map((value) => <option key={value} value={value}>{value === 'access' ? 'Access & diagnostics' : value}</option>)}</select></label>
    {history.isError ? <div role="alert"><p>{getErrorMessage(history.error)}</p><Button variant="secondary" onClick={() => void history.refetch()}>Try again</Button></div> : null}
    <DataTable title="Change history" description="Credential values are never shown." data={history.data?.data ?? []} columns={columns} getRowId={(row) => row.id} isLoading={history.isLoading} hasError={history.isError} enableSearch={false} manualPagination pageIndex={offset / 20} pageSize={20} pageCount={Math.ceil((history.data?.pagination.total ?? 0) / 20)} totalResults={history.data?.pagination.total ?? 0} onPageChange={(page) => setBrowse((current) => ({ ...current, offset: page * 20 }))} emptyTitle="No settings changes yet" emptyDescription="Saved changes will appear here with the author and time." />
  </div>
}
