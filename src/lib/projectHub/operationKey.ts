/**
 * Mutation operation keys guard against duplicate submits after uncertain network outcomes.
 * Server pattern: /^[A-Za-z0-9-]{8,100}$/, random UUIDs match it.
 */
export function stableOperationKey(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`
}

/** Deterministic string of a payload; key order does not matter. */
export function payloadFingerprint(payload: unknown): string {
  return JSON.stringify(normalizePayload(payload))
}

function normalizePayload(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizePayload)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([key, item]) => [key, normalizePayload(item)]),
    )
  }
  return value
}
