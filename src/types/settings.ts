export type InventoryWorkbookOptionalColumnKey =
  | 'latinName' | 'potSize' | 'height' | 'unitOfMeasure' | 'shape' | 'origin' | 'colorType'
  | 'variety' | 'grade' | 'potType' | 'supplierName' | 'salePrice' | 'imageUrl' | 'published'
  | 'featured' | 'catalogVisibility' | 'tags' | 'brand' | 'costPrice'

export interface SettingsData {
  general: { appName: string; liveUpdates: boolean; inventoryAutosave: boolean; inventoryWorkbookColumns: InventoryWorkbookOptionalColumnKey[]; inventoryHiddenCategoryIds: string[] }
  accounting: { enabled: boolean; autoInvoice: boolean; strictPosting: boolean; defaultCurrency: string; defaultTaxRate: string; paymentTermsDays: number; timezone: string }
  connections: { storeUrl: string; mediaUsername: string; productSync: boolean }
  access: { sessionSeconds: number; errorEndpoint: string }
}
export type SettingsSection = keyof SettingsData
export type SecretName = 'consumerKey' | 'consumerSecret' | 'webhookSecret' | 'mediaPassword'
export type SecretPatch = Partial<Record<SecretName, string | null>>
export type ConnectionProvider = 'store' | 'media'
export interface ConnectionTest { status: 'Not tested' | 'Test passed' | 'Test failed'; testedAt?: string; message?: string; proof?: string }
export interface AdminSettings extends SettingsData {
  version: number
  ledgerCurrency: string
  updatedAt: string
  updatedBy: string | null
  updatedByName?: string | null
  secrets: Record<SecretName, boolean>
  connectionTests: Record<ConnectionProvider, ConnectionTest>
}
export interface RuntimeSettings {
  version: number
  general: SettingsData['general']
  accountingEnabled: boolean
  accounting?: SettingsData['accounting']
  ledgerCurrency?: string
  errorEndpoint: string
}
export interface SettingsPatch {
  version: number
  values: Partial<SettingsData['general']> | SettingsData['accounting'] | SettingsData['connections'] | SettingsData['access']
  secrets?: SecretPatch
  acknowledgeImpact: boolean
  testProofs?: Partial<Record<ConnectionProvider, string>>
}
export interface SettingsHistory {
  id: string
  action: string
  actorName: string
  createdAt: string
  metadata: { section?: SettingsSection; before?: Record<string, unknown>; after?: Record<string, unknown>; credentials?: Record<string, string>; source?: string; version?: number }
}
