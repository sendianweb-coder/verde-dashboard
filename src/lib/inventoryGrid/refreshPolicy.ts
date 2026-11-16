export type WorkbookRefreshMode = 'refresh' | 'confirm-discard' | 'disabled'

export function getWorkbookRefreshMode(hasLocalChanges: boolean, isStale: boolean): WorkbookRefreshMode {
  if (!hasLocalChanges) return 'refresh'
  return isStale ? 'confirm-discard' : 'disabled'
}
