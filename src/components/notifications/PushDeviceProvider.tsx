import type { ReactNode } from 'react'

import { PushDeviceContext } from '@/components/notifications/pushDeviceContext'
import { usePushDevice } from '@/hooks/usePushDevice'

/** One reconciliation/query owner for the signed-in user; the bell UI and SSE read it. */
export function PushDeviceProvider({ userId, children }: { userId: string | undefined; children: ReactNode }) {
  const value = usePushDevice(userId)
  return <PushDeviceContext.Provider value={value}>{children}</PushDeviceContext.Provider>
}
