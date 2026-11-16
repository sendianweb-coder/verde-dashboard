import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  createAccount,
  createInvoice,
  createJournalEntry,
  createPayment,
  deleteAccount,
  getAccountTree,
  getAccounts,
  getInvoice,
  getInvoices,
  getJournalEntries,
  getJournalEntry,
  getLedger,
  getPayments,
  getProfitAndLoss,
  getTrialBalance,
  issueInvoice,
  reverseJournalEntry,
  reversePayment,
  updateAccount,
  voidInvoice,
} from '@/api/accounts.api'
import type {
  AccountsListParams,
  CreateAccountPayload,
  CreateInvoicePayload,
  CreateJournalEntryPayload,
  CreatePaymentPayload,
  InvoiceListParams,
  JournalListParams,
  LedgerParams,
  PaymentListParams,
  ReportParams,
  UpdateAccountPayload,
} from '@/types/accounts'

const ACCOUNTS_STALE_TIME = 60_000

export const accountsQueryKeys = {
  all: ['accounts'] as const,
  list: (params?: AccountsListParams) => ['accounts', 'list', params] as const,
  tree: ['accounts', 'tree'] as const,
  journal: (params?: JournalListParams) => ['accounts', 'journal', params] as const,
  journalEntry: (id: string) => ['accounts', 'journal', 'detail', id] as const,
  ledger: (params?: LedgerParams) => ['accounts', 'ledger', params] as const,
  invoices: (params?: InvoiceListParams) => ['accounts', 'invoices', params] as const,
  invoice: (id: string) => ['accounts', 'invoices', 'detail', id] as const,
  payments: (params?: PaymentListParams) => ['accounts', 'payments', params] as const,
  trialBalance: (params?: ReportParams) => ['accounts', 'reports', 'trial-balance', params] as const,
  profitAndLoss: (params?: ReportParams) => ['accounts', 'reports', 'profit-and-loss', params] as const,
}

/** Invalidate every derived accounting view after a financial mutation. */
function invalidateAccountsData(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ['accounts'] })
  // Project hub finance views mirror invoice/payment balances.
  void queryClient.invalidateQueries({ queryKey: ['projects', 'detail'] })
}

// --- Chart of Accounts ---
export function useAccounts(params?: AccountsListParams, enabled = true) {
  return useQuery({
    queryKey: accountsQueryKeys.list(params),
    queryFn: () => getAccounts(params),
    enabled,
    staleTime: ACCOUNTS_STALE_TIME,
  })
}

export function useAccountTree(enabled = true) {
  return useQuery({
    queryKey: accountsQueryKeys.tree,
    queryFn: getAccountTree,
    enabled,
    staleTime: ACCOUNTS_STALE_TIME,
  })
}

export function useCreateAccount() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateAccountPayload) => createAccount(payload),
    onSuccess: () => invalidateAccountsData(queryClient),
  })
}

export function useUpdateAccount() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateAccountPayload }) => updateAccount(id, payload),
    onSuccess: () => invalidateAccountsData(queryClient),
  })
}

export function useDeleteAccount() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteAccount(id),
    onSuccess: () => invalidateAccountsData(queryClient),
  })
}

// --- Journal ---
export function useJournalEntries(params?: JournalListParams, enabled = true) {
  return useQuery({
    queryKey: accountsQueryKeys.journal(params),
    queryFn: () => getJournalEntries(params),
    enabled,
    staleTime: 30_000,
  })
}

export function useJournalEntry(id?: string) {
  return useQuery({
    queryKey: accountsQueryKeys.journalEntry(id ?? ''),
    queryFn: () => getJournalEntry(id as string),
    enabled: Boolean(id),
    staleTime: 30_000,
  })
}

export function useCreateJournalEntry() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateJournalEntryPayload) => createJournalEntry(payload),
    onSuccess: () => invalidateAccountsData(queryClient),
  })
}

export function useReverseJournalEntry() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => reverseJournalEntry(id, reason),
    onSuccess: () => invalidateAccountsData(queryClient),
  })
}

// --- Ledger ---
export function useLedger(params?: LedgerParams, enabled = true) {
  return useQuery({
    queryKey: accountsQueryKeys.ledger(params),
    queryFn: () => getLedger(params),
    enabled,
    staleTime: 30_000,
  })
}

// --- Invoices ---
export function useInvoices(params?: InvoiceListParams, enabled = true) {
  return useQuery({
    queryKey: accountsQueryKeys.invoices(params),
    queryFn: () => getInvoices(params),
    enabled,
    staleTime: 30_000,
  })
}

export function useInvoice(id?: string) {
  return useQuery({
    queryKey: accountsQueryKeys.invoice(id ?? ''),
    queryFn: () => getInvoice(id as string),
    enabled: Boolean(id),
    staleTime: 30_000,
  })
}

export function useCreateInvoice() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateInvoicePayload) => createInvoice(payload),
    onSuccess: () => invalidateAccountsData(queryClient),
  })
}

export function useIssueInvoice() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => issueInvoice(id),
    onSuccess: () => invalidateAccountsData(queryClient),
  })
}

export function useVoidInvoice() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => voidInvoice(id, reason),
    onSuccess: () => invalidateAccountsData(queryClient),
  })
}

// --- Payments ---
export function usePayments(params?: PaymentListParams, enabled = true) {
  return useQuery({
    queryKey: accountsQueryKeys.payments(params),
    queryFn: () => getPayments(params),
    enabled,
    staleTime: 30_000,
  })
}

export function useCreatePayment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreatePaymentPayload) => createPayment(payload),
    onSuccess: () => invalidateAccountsData(queryClient),
  })
}

export function useReversePayment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => reversePayment(id, reason),
    onSuccess: () => invalidateAccountsData(queryClient),
  })
}

// --- Reports ---
export function useTrialBalance(params?: ReportParams, enabled = true) {
  return useQuery({
    queryKey: accountsQueryKeys.trialBalance(params),
    queryFn: () => getTrialBalance(params),
    enabled,
    staleTime: 30_000,
  })
}

export function useProfitAndLoss(params?: ReportParams, enabled = true) {
  return useQuery({
    queryKey: accountsQueryKeys.profitAndLoss(params),
    queryFn: () => getProfitAndLoss(params),
    enabled,
    staleTime: 30_000,
  })
}
