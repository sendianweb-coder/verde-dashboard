import { Link, NavLink, Outlet } from 'react-router-dom'

import { cn } from '@/lib/utils'
import { useAccountsAccess } from './useAccountsAccess'
import { useRuntimeSettings } from '@/hooks/useSettings'
import { Button } from '@/components/ui/button'
import { getErrorMessage } from '@/lib/errors'

const allTabs = [
  { label: 'Overview', to: '/accounts', end: true },
  { label: 'Chart of Accounts', to: '/accounts/chart' },
  { label: 'Journal', to: '/accounts/journal', manageOnly: true },
  { label: 'Ledger', to: '/accounts/ledger' },
  { label: 'Invoices', to: '/accounts/invoices' },
  { label: 'Payments', to: '/accounts/payments', manageOnly: true },
  { label: 'Reports', to: '/accounts/reports', manageOnly: true },
]

export function AccountsLayout() {
  const { canManage } = useAccountsAccess()
  const tabs = allTabs.filter((tab) => canManage || !tab.manageOnly)
  const runtime = useRuntimeSettings()
  if (!runtime.data) return <div role="status" className="space-y-3"><p>{runtime.isError ? getErrorMessage(runtime.error) : 'Loading accounting settings…'}</p>{runtime.isError ? <Button variant="secondary" onClick={() => void runtime.refetch()}>Try again</Button> : null}</div>
  if (!runtime.data.accountingEnabled) return <section className="rounded-xl border border-border bg-surface-raised p-6"><h1 className="text-xl font-semibold">Accounting is disabled</h1><p className="mt-2 text-sm text-text-secondary">Existing records have not been deleted. An administrator can enable accounting in Settings.</p></section>

  return (
    <div className="space-y-5">
      <nav aria-label="Accounts sections" className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-surface-raised p-1">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              cn(
                'whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600',
                isActive ? 'bg-brand-600 text-text-inverse' : 'text-text-secondary hover:bg-surface hover:text-text-primary',
              )
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>

      {!canManage ? (
        <p className="rounded-lg border border-border bg-surface px-4 py-2 text-sm text-text-secondary" role="note">
          Read-only access. Financial changes are limited to Admin and Accountant roles.
        </p>
      ) : null}

      <Outlet />

      <p className="pt-2 text-xs text-text-muted">
        Ledger currency: {runtime.data.ledgerCurrency}. Accounting timezone: {runtime.data.accounting?.timezone}. Figures are derived from posted journal entries. <Link className="underline" to="/accounts/reports">Reconcile with reports</Link>.
      </p>
    </div>
  )
}
