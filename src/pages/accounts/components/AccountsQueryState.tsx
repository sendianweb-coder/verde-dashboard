import { ShieldAlert } from 'lucide-react'

import { getErrorMessage } from '@/lib/errors'
import { isAccountsModuleDisabled } from '@/lib/accountsErrors'
import { Button } from '@/components/ui/button'

interface QueryStateProps {
  isLoading: boolean
  error: unknown
  onRetry?: () => void
  loadingLabel?: string
}

/** Shared loading/error state for Accounts queries, including disabled-module messaging. */
export function AccountsQueryState({ isLoading, error, onRetry, loadingLabel = 'Loading accounting data…' }: QueryStateProps) {
  if (isLoading) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-raised px-4 py-6 text-sm text-text-secondary" role="status" aria-live="polite">
        <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-border border-t-brand-600" />
        {loadingLabel}
      </div>
    )
  }

  if (error) {
    const disabled = isAccountsModuleDisabled(error)
    const message = disabled
      ? 'The Accounts module is turned off for this environment. Ask an administrator to enable it before using these screens.'
      : getErrorMessage(error, { context: 'load' })

    return (
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface-raised px-4 py-6" role="alert">
        <div className="flex items-start gap-2">
          <ShieldAlert className="mt-0.5 size-5 text-rejected-text" aria-hidden="true" />
          <div>
            <p className="text-sm font-medium text-text-primary">
              {disabled ? 'Accounts module disabled' : 'Accounting data is unavailable'}
            </p>
            <p className="mt-1 text-sm text-text-secondary">{message}</p>
          </div>
        </div>
        {onRetry ? (
          <div>
            <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
              Try again
            </Button>
          </div>
        ) : null}
      </div>
    )
  }

  return null
}
