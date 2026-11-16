// DTOs mirroring the Accounts module API (server: src/routes/accounts, src/routes/invoices).
// Accounting decimals stay strings end-to-end; never convert to float for display math.

export type AccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE'
export type AccountStatus = 'ACTIVE' | 'INACTIVE'

export interface Account {
  id: string
  code: string
  name: string
  type: AccountType
  status: AccountStatus
  isSystem: boolean
  parentId: string | null
  depth: number
}

export interface AccountTreeNode extends Account {
  children: AccountTreeNode[]
}

export interface CreateAccountPayload {
  code: string
  name: string
  type: AccountType
  parentId?: string
}

export interface UpdateAccountPayload {
  name?: string
  status?: AccountStatus
}

export interface JournalLineInput {
  accountId: string
  debit?: string
  credit?: string
  description?: string
}

export interface JournalEntryLine {
  id: string
  entryId: string
  accountId: string
  debit: string
  credit: string
  description: string | null
  projectId: string | null
  productId: string | null
  account?: { id: string; code: string; name: string }
}

export interface JournalEntry {
  id: string
  publicId: number
  postingKey: string
  entryDate: string
  description: string | null
  status: string
  sourceType: string | null
  sourceId: string | null
  projectId: string | null
  reversalOfId: string | null
  actorId: string
  createdAt: string
  lines: JournalEntryLine[]
}

export interface PostedJournalEntry {
  id: string
  publicId: number
  postingKey: string
  totalDebit: string
  totalCredit: string
  existing: boolean
}

export interface CreateJournalEntryPayload {
  entryDate?: string
  description?: string
  lines: JournalLineInput[]
}

export interface LedgerRow {
  entryId: string
  postingKey: string
  entryDate: string
  description: string | null
  sourceType: string | null
  sourceId: string | null
  account: { id: string; code: string; name: string; type: AccountType }
  debit: string
  credit: string
  runningBalance: string
}

export type InvoiceStatus = 'DRAFT' | 'ISSUED' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | 'VOID'

export interface InvoiceItem {
  id: string
  invoiceId: string
  productId: string | null
  description: string
  sku: string | null
  quantity: string
  unitPrice: string
  taxRate: string
  lineTotal: string
}

export type PaymentStatus = 'COMPLETED' | 'REVERSED'

export interface Payment {
  id: string
  publicId: number
  numberYear: number
  invoiceId: string
  amount: string
  paymentDate: string
  method: string
  depositAccountId: string
  reference: string | null
  note: string | null
  status: PaymentStatus
  reversalReason: string | null
  reversedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface Invoice {
  id: string
  publicId: number
  numberYear: number
  customerId: string
  orderId: string | null
  projectId: string | null
  status: InvoiceStatus
  issueDate: string | null
  dueDate: string | null
  currency: string
  subtotal: string
  taxAmount: string
  discount: string
  totalAmount: string
  paidAmount: string
  balanceDue: string
  notes: string | null
  voidReason: string | null
  voidedAt: string | null
  createdAt: string
  updatedAt: string
  items: InvoiceItem[]
  payments?: Payment[]
}

export interface InvoiceLineInput {
  productId?: string
  description: string
  quantity: string
  unitPrice: string
  taxRate?: string
}

export interface CreateInvoicePayload {
  customerId: string
  projectId?: string
  currency?: string
  discount?: string
  notes?: string
  items: InvoiceLineInput[]
}

export interface CreatePaymentPayload {
  invoiceId: string
  amount: string
  paymentDate?: string
  method: string
  depositAccountId: string
  reference?: string
  note?: string
}

export interface TrialBalanceRow {
  accountId: string
  code: string
  name: string
  type: AccountType
  totalDebit: string
  totalCredit: string
  balanceDebit: string
  balanceCredit: string
}

export interface TrialBalance {
  asOf: string | null
  rows: TrialBalanceRow[]
  totalDebit: string
  totalCredit: string
}

export interface ProfitAndLossLine {
  accountId: string
  code: string
  name: string
  amount: string
}

export interface ProfitAndLoss {
  from: string
  to: string
  projectId?: string
  revenue: ProfitAndLossLine[]
  expenses: ProfitAndLossLine[]
  totalRevenue: string
  totalExpenses: string
  netProfit: string
}

export interface AccountsListParams {
  type?: AccountType
  status?: AccountStatus
  search?: string
}

export interface JournalListParams {
  from?: string
  to?: string
  sourceType?: string
  limit?: number
  offset?: number
}

export interface InvoiceListParams {
  status?: InvoiceStatus
  customerId?: string
  projectId?: string
  limit?: number
  offset?: number
}

export interface PaymentListParams {
  invoiceId?: string
  projectId?: string
  limit?: number
  offset?: number
}

export interface LedgerParams {
  accountId?: string
  projectId?: string
  from?: string
  to?: string
}

export interface ReportParams {
  from?: string
  to?: string
  asOf?: string
  projectId?: string
}
