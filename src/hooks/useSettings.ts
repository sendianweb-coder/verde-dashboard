import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getAdminSettings, getPublicSettings, getRuntimeSettings, getSettingsHistory, updateSettings } from '@/api/settings.api'
import { generalSettingsAffectWorkbook } from '@/lib/settingsForm'
import { useAuthStore } from '@/store/authStore'
import type { AdminSettings, RuntimeSettings, SettingsPatch, SettingsSection } from '@/types/settings'

export const settingsQueryKeys = { public: ['settings', 'public'] as const, runtime: ['settings', 'runtime'] as const, admin: ['settings', 'admin'] as const, history: ['settings', 'history'] as const }
export function usePublicSettings() {
  return useQuery({ queryKey: settingsQueryKeys.public, queryFn: getPublicSettings, staleTime: 30_000, retry: false })
}
export function useRuntimeSettings() {
  const authenticated = useAuthStore((state) => state.isAuthenticated)
  return useQuery({ queryKey: settingsQueryKeys.runtime, queryFn: getRuntimeSettings, enabled: authenticated, staleTime: 30_000, refetchInterval: authenticated ? 60_000 : false, refetchOnWindowFocus: 'always' })
}
export function useAdminSettings() {
  return useQuery({ queryKey: settingsQueryKeys.admin, queryFn: getAdminSettings, staleTime: 0, gcTime: 0 })
}
export function useUpdateSettings() {
  const client = useQueryClient()
  return useMutation({
    gcTime: 0,
    mutationFn: ({ section, payload }: { section: SettingsSection; payload: SettingsPatch }) => updateSettings(section, payload),
    onSuccess: (saved, variables) => {
      const previousGeneral = client.getQueryData<AdminSettings>(settingsQueryKeys.admin)?.general ?? client.getQueryData<RuntimeSettings>(settingsQueryKeys.runtime)?.general
      const affectsWorkbook = variables.section !== 'general' || !previousGeneral || generalSettingsAffectWorkbook(previousGeneral, saved.general)
      if ('accounting' in saved) client.setQueryData(settingsQueryKeys.admin, saved)
      void client.invalidateQueries({ queryKey: ['settings'] })
      if (affectsWorkbook) void client.invalidateQueries({ queryKey: ['inventory-workbook'] })
      for (const key of ['accounts', 'projects', 'projectHub', 'products', 'invoices']) void client.invalidateQueries({ queryKey: [key] })
    },
  })
}
export function useSettingsHistory(offset: number, section?: SettingsSection) {
  return useQuery({ queryKey: [...settingsQueryKeys.history, offset, section], queryFn: () => getSettingsHistory({ limit: 20, offset, section }), gcTime: 0 })
}
