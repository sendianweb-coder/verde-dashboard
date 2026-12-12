import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'

import './index.css'
import App from './App.tsx'
import { queryClient } from '@/lib/queryClient'
import { initInstallPromptCapture } from '@/lib/pwa/install'
import { initServiceWorker } from '@/lib/pwa/serviceWorker'

initInstallPromptCapture()
initServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
)
