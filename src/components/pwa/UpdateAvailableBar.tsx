import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { useServiceWorkerUpdate } from '@/hooks/usePwa'

export function UpdateAvailableBar() {
  const applyUpdate = useServiceWorkerUpdate()
  const [dismissed, setDismissed] = useState(false)

  if (!applyUpdate || dismissed) {
    return null
  }

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-brand-50 px-4 py-2 text-sm text-text-primary lg:px-6"
    >
      <p>A new version of Verde is available. Reload after you finish your current edits.</p>
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={() => setDismissed(true)}>
          Later
        </Button>
        <Button type="button" size="sm" onClick={applyUpdate}>
          Reload
        </Button>
      </div>
    </div>
  )
}
