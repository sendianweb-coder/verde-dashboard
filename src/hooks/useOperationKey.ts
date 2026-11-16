import { useRef } from 'react'

import { payloadFingerprint, stableOperationKey } from '@/lib/projectHub/operationKey'

interface OperationKeyHandle {
  key: string
  fingerprint: string | null
}

/**
 * One operation key per dialog-open draft: the same payload reuses it across retries,
 * an edited payload rotates it, and a dialog reset generates a fresh key.
 */
export function useOperationKey(prefix: string) {
  const handle = useRef<OperationKeyHandle>({ key: stableOperationKey(prefix), fingerprint: null })

  const take = (payload: unknown): string => {
    const fingerprint = payloadFingerprint(payload)
    if (handle.current.fingerprint !== fingerprint) handle.current = { key: stableOperationKey(prefix), fingerprint }
    return handle.current.key
  }

  const reset = (): void => {
    handle.current = { key: stableOperationKey(prefix), fingerprint: null }
  }

  return { take, reset }
}
