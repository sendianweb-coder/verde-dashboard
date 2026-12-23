import { apiClient } from '@/api/client'
import type { ApiSuccessResponse, OffsetPaginatedResponse } from '@/types/common'
import type { AdminSettings, ConnectionProvider, ConnectionTest, RuntimeSettings, SecretPatch, SettingsData, SettingsHistory, SettingsPatch, SettingsSection } from '@/types/settings'

export async function getPublicSettings() {
  const { data } = await apiClient.get<ApiSuccessResponse<{ appName: string }>>('/settings/public')
  return data.data
}
export async function getRuntimeSettings() {
  const { data } = await apiClient.get<ApiSuccessResponse<RuntimeSettings>>('/settings/runtime')
  return data.data
}
export async function getAdminSettings() {
  const { data } = await apiClient.get<ApiSuccessResponse<AdminSettings>>('/admin/settings')
  return data.data
}
export async function updateSettings(section: SettingsSection, payload: SettingsPatch) {
  const { data } = await apiClient.patch<ApiSuccessResponse<AdminSettings | Pick<AdminSettings, 'general' | 'version'>>>(`/admin/settings/${section}`, payload)
  return data.data
}
export async function testSettingsConnection(provider: ConnectionProvider, payload: { version: number; values: SettingsData['connections']; secrets: SecretPatch }) {
  const { data } = await apiClient.post<ApiSuccessResponse<ConnectionTest>>(`/admin/settings/connections/${provider}/test`, payload)
  return data.data
}
export async function getSettingsHistory(params: { limit: number; offset: number; section?: SettingsSection }) {
  const { data } = await apiClient.get<OffsetPaginatedResponse<SettingsHistory>>('/admin/settings/history', { params })
  return data
}
