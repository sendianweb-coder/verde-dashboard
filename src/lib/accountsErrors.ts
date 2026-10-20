import axios from 'axios'

interface ApiErrorBody {
  code?: string
  error?: string
}

export function getApiErrorCode(error: unknown): string | null {
  if (!axios.isAxiosError(error)) return null
  const body = error.response?.data as ApiErrorBody | undefined
  return body?.code ?? null
}

export function isAccountsModuleDisabled(error: unknown): boolean {
  return getApiErrorCode(error) === 'ACCOUNTS_MODULE_DISABLED'
}
