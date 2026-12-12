import { createContext, useContext } from 'react'

import type { PushDeviceController } from '@/hooks/usePushDevice'

export const PushDeviceContext = createContext<PushDeviceController | null>(null)

export function usePushDeviceContext(): PushDeviceController {
  const context = useContext(PushDeviceContext)
  if (!context) {
    throw new Error('usePushDeviceContext must be used inside PushDeviceProvider')
  }
  return context
}
