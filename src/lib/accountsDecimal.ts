// Exact decimal helpers for money display and journal validation.
// Amounts arrive from the API as decimal strings; do not round-trip through float for math.

export const DECIMAL_SCALE = 4

/** Parse a decimal string into a scaled BigInt (4 dp). Returns null when invalid. */
export function parseDecimalScaled(value: string | number | null | undefined): bigint | null {
  if (value === null || value === undefined) return null
  const raw = String(value).trim()
  if (!/^-?\d+(\.\d+)?$/.test(raw)) return null

  const negative = raw.startsWith('-')
  const unsigned = negative ? raw.slice(1) : raw
  const [whole, fraction = ''] = unsigned.split('.')
  const paddedFraction = `${fraction}${'0'.repeat(DECIMAL_SCALE)}`.slice(0, DECIMAL_SCALE)
  const scaled = BigInt(whole) * BigInt(10) ** BigInt(DECIMAL_SCALE) + BigInt(paddedFraction || '0')
  return negative ? -scaled : scaled
}

export function decimalsEqual(a: string, b: string): boolean {
  const left = parseDecimalScaled(a)
  const right = parseDecimalScaled(b)
  if (left === null || right === null) return false
  return left === right
}

function groupInteger(integerPart: string): string {
  return integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** Group thousands without float conversion. Rounds half-up at the display precision. */
export function formatDecimal(value: string | number | null | undefined, fractionDigits = 2): string {
  const scaled = parseDecimalScaled(value)
  if (scaled === null) return '—'

  const digits = Math.min(Math.max(fractionDigits, 0), DECIMAL_SCALE)
  const negative = scaled < 0n
  const absolute = negative ? -scaled : scaled

  // Round half-up from 4dp to the requested precision.
  const divisor = 10n ** BigInt(DECIMAL_SCALE - digits)
  const rounded = digits === DECIMAL_SCALE ? absolute : (absolute + divisor / 2n) / divisor

  const whole = rounded / 10n ** BigInt(digits)
  const fraction = rounded % 10n ** BigInt(digits)
  const fractionString = fraction.toString().padStart(digits, '0')
  const sign = negative && rounded !== 0n ? '-' : ''

  return digits > 0 ? `${sign}${groupInteger(whole.toString())}.${fractionString}` : `${sign}${groupInteger(whole.toString())}`
}

export function formatMoney(value: string | number | null | undefined, currency?: string | null): string {
  const formatted = formatDecimal(value, 2)
  if (formatted === '—') return formatted
  return currency ? `${formatted} ${currency}` : formatted
}

/** Exact sum of decimal strings, returned as a formatted string. */
export function sumDecimals(values: Array<string | number | null | undefined>): string {
  let total = 0n
  for (const value of values) {
    const scaled = parseDecimalScaled(value)
    if (scaled !== null) total += scaled
  }
  const negative = total < 0n
  const absolute = negative ? -total : total
  const whole = absolute / BigInt(10) ** BigInt(DECIMAL_SCALE)
  const fraction = absolute % BigInt(10) ** BigInt(DECIMAL_SCALE)
  return `${negative ? '-' : ''}${whole.toString()}.${fraction.toString().padStart(DECIMAL_SCALE, '0')}`
}

/** True when the amount string is a non-negative decimal with at most 4 dp. */
export function isValidAmount(value: string, allowZero = true): boolean {
  if (!/^\d+(\.\d{1,4})?$/.test(value.trim())) return false
  const scaled = parseDecimalScaled(value)
  if (scaled === null) return false
  return allowZero ? scaled >= 0n : scaled > 0n
}
