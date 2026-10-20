import { Link, NavLink, Outlet } from 'react-router-dom'

import { cn } from '@/lib/utils'
import { useAccountsAccess } from './useAccountsAccess'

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
        Figures are derived from posted journal entries. <Link className="underline" to="/accounts/reports">Reconcile with reports</Link>.
      </p>
    </div>
  )
}
