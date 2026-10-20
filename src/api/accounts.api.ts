import { apiClient } from '@/api/client'
import type {
  Account,
  AccountTreeNode,
  AccountsListParams,
  CreateAccountPayload,
  CreateInvoicePayload,
  CreateJournalEntryPayload,
  CreatePaymentPayload,
  Invoice,
  InvoiceListParams,
  JournalEntry,
  JournalListParams,
  LedgerParams,
  LedgerRow,
  Payment,
  PaymentListParams,
  PostedJournalEntry,
  ProfitAndLoss,
  ReportParams,
  TrialBalance,
  UpdateAccountPayload,
} from '@/types/accounts'
import type { ApiSuccessResponse, OffsetPaginationMeta } from '@/types/common'

type PaginatedData<T> = ApiSuccessResponse<T[]> & { pagination: OffsetPaginationMeta }

// --- Chart of Accounts ---
export async function getAccounts(params?: AccountsListParams): Promise<Account[]> {
  const { data } = await apiClient.get<ApiSuccessResponse<Account[]>>('/accounts', { params })
  return data.data
}

export async function getAccountTree(): Promise<AccountTreeNode[]> {
  const { data } = await apiClient.get<ApiSuccessResponse<AccountTreeNode[]>>('/accounts/tree')
  return data.data
}

export async function createAccount(payload: CreateAccountPayload): Promise<Account> {
  const { data } = await apiClient.post<ApiSuccessResponse<Account>>('/accounts', payload)
  return data.data
}

export async function updateAccount(id: string, payload: UpdateAccountPayload): Promise<Account> {
  const { data } = await apiClient.patch<ApiSuccessResponse<Account>>(`/accounts/${id}`, payload)
  return data.data
}

export async function deleteAccount(id: string): Promise<{ id: string }> {
  const { data } = await apiClient.delete<ApiSuccessResponse<{ id: string }>>(`/accounts/${id}`)
  return data.data
}

// --- Journal ---
export async function getJournalEntries(params?: JournalListParams): Promise<PaginatedData<JournalEntry>> {
  const { data } = await apiClient.get<PaginatedData<JournalEntry>>('/journal-entries', { params })
  return data
}

export async function getJournalEntry(id: string): Promise<JournalEntry> {
  const { data } = await apiClient.get<ApiSuccessResponse<JournalEntry>>(`/journal-entries/${id}`)
  return data.data
}

export async function createJournalEntry(payload: CreateJournalEntryPayload): Promise<PostedJournalEntry> {
  const { data } = await apiClient.post<ApiSuccessResponse<PostedJournalEntry>>('/journal-entries', payload)
  return data.data
}

export async function reverseJournalEntry(id: string, reason: string): Promise<PostedJournalEntry> {
  const { data } = await apiClient.post<ApiSuccessResponse<PostedJournalEntry>>(`/journal-entries/${id}/reverse`, { reason })
  return data.data
}

// --- Ledger ---
export async function getLedger(params?: LedgerParams): Promise<LedgerRow[]> {
  const { data } = await apiClient.get<ApiSuccessResponse<LedgerRow[]>>('/ledger', { params })
  return data.data
}

// --- Invoices ---
export async function getInvoices(params?: InvoiceListParams): Promise<PaginatedData<Invoice>> {
  const { data } = await apiClient.get<PaginatedData<Invoice>>('/invoices', { params })
  return data
}

export async function getInvoice(id: string): Promise<Invoice> {
  const { data } = await apiClient.get<ApiSuccessResponse<Invoice>>(`/invoices/${id}`)
  return data.data
}

export async function createInvoice(payload: CreateInvoicePayload): Promise<Invoice> {
  const { data } = await apiClient.post<ApiSuccessResponse<Invoice>>('/invoices', payload)
  return data.data
}

export async function issueInvoice(id: string): Promise<Invoice> {
  const { data } = await apiClient.post<ApiSuccessResponse<Invoice>>(`/invoices/${id}/issue`)
  return data.data
}

export async function voidInvoice(id: string, reason: string): Promise<Invoice> {
  const { data } = await apiClient.post<ApiSuccessResponse<Invoice>>(`/invoices/${id}/void`, { reason })
  return data.data
}

// --- Payments ---
export async function getPayments(params?: PaymentListParams): Promise<PaginatedData<Payment>> {
  const { data } = await apiClient.get<PaginatedData<Payment>>('/payments', { params })
  return data
}

export async function createPayment(payload: CreatePaymentPayload): Promise<Payment> {
  const { data } = await apiClient.post<ApiSuccessResponse<Payment>>('/payments', payload)
  return data.data
}

export async function reversePayment(id: string, reason: string): Promise<Payment> {
  const { data } = await apiClient.post<ApiSuccessResponse<Payment>>(`/payments/${id}/reverse`, { reason })
  return data.data
}

// --- Reports ---
export async function getTrialBalance(params?: ReportParams): Promise<TrialBalance> {
  const { data } = await apiClient.get<ApiSuccessResponse<TrialBalance>>('/reports/trial-balance', { params })
  return data.data
}

export async function getProfitAndLoss(params?: ReportParams): Promise<ProfitAndLoss> {
  const { data } = await apiClient.get<ApiSuccessResponse<ProfitAndLoss>>('/reports/profit-and-loss', { params })
  return data.data
}
