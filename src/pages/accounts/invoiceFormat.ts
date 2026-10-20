import type { Invoice, Payment } from '@/types/accounts'

const pad = (value: number, length: number) => String(value).padStart(length, '0')

/** Display convention until the API returns formatted invoice references. */
export function formatInvoiceNumber(invoice: Pick<Invoice, 'numberYear' | 'publicId'>): string {
  return `INV-${invoice.numberYear}-${pad(invoice.publicId, 5)}`
}

/** Display convention until the API returns formatted payment references. */
export function formatPaymentNumber(payment: Pick<Payment, 'numberYear' | 'publicId'>): string {
  return `PAY-${payment.numberYear}-${pad(payment.publicId, 5)}`
}
