import axios from 'axios'

import { useAuthStore } from '@/store/authStore'
import { queryClient } from '@/lib/queryClient'
import { LOGIN_RETURN_PATH_KEY, loginReturnPath } from '@/lib/pwa/push'

const baseURL = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

export const apiClient = axios.create({
  baseURL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
})

apiClient.interceptors.request.use((requestConfig) => {
  const token = useAuthStore.getState().accessToken

  if (token) {
    requestConfig.headers.Authorization = `Bearer ${token}`
  }

  return requestConfig
})

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401) {
      queryClient.removeQueries({ queryKey: ['settings'] })
      // Account-scoped inbox and device state must not survive a rejected session.
      queryClient.removeQueries({ queryKey: ['notifications'] })
      queryClient.removeQueries({ queryKey: ['push'] })
      useAuthStore.getState().clearAuth()

      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        const returnTo = loginReturnPath(window.location.pathname + window.location.search, window.location.origin)
        if (returnTo) sessionStorage.setItem(LOGIN_RETURN_PATH_KEY, returnTo)
        window.location.replace('/login')
      }
    }

    return Promise.reject(error)
  },
)
