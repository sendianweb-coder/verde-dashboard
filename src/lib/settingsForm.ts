import { z } from 'zod'
import type { RuntimeSettings, SecretPatch, SettingsData, SettingsSection } from '@/types/settings'

const url = z.union([z.literal(''), z.string().url('Enter a complete website address')])
export const settingsFormSchema = z.object({
  general: z.object({
    appName: z.string().trim().min(1, 'Enter an application name').max(100),
    liveUpdates: z.boolean(),
    inventoryAutosave: z.boolean(),
    inventoryWorkbookColumns: z.array(z.enum([
      'latinName', 'potSize', 'height', 'unitOfMeasure', 'shape', 'origin', 'colorType', 'variety', 'grade', 'potType', 'supplierName',
      'salePrice', 'imageUrl', 'published', 'featured', 'catalogVisibility', 'tags', 'brand', 'costPrice',
    ])).max(19),
    inventoryHiddenCategoryIds: z.array(z.string().trim().min(1).max(191)).max(1000).refine((ids) => new Set(ids).size === ids.length, 'Hidden categories must be unique'),
  }),
  accounting: z.object({ enabled: z.boolean(), autoInvoice: z.boolean(), strictPosting: z.boolean(), defaultCurrency: z.string().regex(/^[A-Z]{3}$/, 'Use three uppercase letters'), defaultTaxRate: z.string().regex(/^\d+(\.\d{1,4})?$/, 'Enter a percentage').refine((value) => Number(value) <= 100, 'Tax cannot exceed 100%'), paymentTermsDays: z.number().int().min(0).max(3650), timezone: z.string().refine((zone) => { try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return true } catch { return false } }, 'Choose a valid timezone') }),
  connections: z.object({ storeUrl: url, mediaUsername: z.string().max(191), productSync: z.boolean() }),
  access: z.object({ sessionSeconds: z.number().int().min(900, 'Use at least 15 minutes').max(2592000, 'Use at most 30 days'), errorEndpoint: url }),
})

export function settingsImpactText(before: SettingsData, after: SettingsData, section: SettingsSection, secrets: SecretPatch): string[] {
  const impacts: string[] = []
  if (section === 'accounting') {
    if (before.accounting.defaultCurrency !== after.accounting.defaultCurrency) impacts.push(`Invoice currency: ${before.accounting.defaultCurrency} → ${after.accounting.defaultCurrency}. Only new drafts change; incompatible currencies cannot be posted to this ledger.`)
    if (before.accounting.timezone !== after.accounting.timezone) impacts.push(`Timezone: ${before.accounting.timezone} → ${after.accounting.timezone}. Future numbering and date views use this zone; existing numbers and timestamps stay unchanged.`)
    if (before.accounting.enabled !== after.accounting.enabled) impacts.push(after.accounting.enabled ? 'Accounting will be enabled for new work.' : 'Accounting will be disabled. New operations will not create accounting entries; existing records stay intact.')
    if (before.accounting.strictPosting !== after.accounting.strictPosting) impacts.push(after.accounting.strictPosting ? 'An accounting error will stop and roll back the related operation.' : 'Operations may finish without an accounting entry. Posting failures will be recorded for follow-up.')
  }
  if (section === 'connections' && Object.values(secrets).includes(null)) impacts.push('Removed credentials cannot be recovered here. Removing a required API credential also turns outgoing sync off.')
  if (section === 'access' && before.access.errorEndpoint !== after.access.errorEndpoint && after.access.errorEndpoint) impacts.push('Confirm this destination is approved to receive sanitised browser errors. It must not contain private API credentials.')
  return impacts
}

export function cleanSecretPatch(patch: SecretPatch): SecretPatch {
  return Object.fromEntries(Object.entries(patch).filter(([, value]) => value === null || (typeof value === 'string' && value.trim() !== '')))
}

export function generalSettingsAffectWorkbook(previous: SettingsData['general'], next: SettingsData['general']): boolean {
  return previous.appName !== next.appName ||
    previous.liveUpdates !== next.liveUpdates ||
    previous.inventoryAutosave !== next.inventoryAutosave ||
    previous.inventoryWorkbookColumns.length !== next.inventoryWorkbookColumns.length ||
    previous.inventoryWorkbookColumns.some((column, index) => column !== next.inventoryWorkbookColumns[index])
}

const sameCategoryIds = (previous: readonly string[], next: readonly string[]) => {
  const nextIds = new Set(next)
  return previous.length === nextIds.size && previous.every((id) => nextIds.has(id))
}

export function shouldRefreshInventoryWorkbook(previous: RuntimeSettings, next: RuntimeSettings): boolean {
  const dataChanged = generalSettingsAffectWorkbook(previous.general, next.general) ||
    previous.accountingEnabled !== next.accountingEnabled ||
    previous.errorEndpoint !== next.errorEndpoint ||
    previous.ledgerCurrency !== next.ledgerCurrency ||
    JSON.stringify(previous.accounting ?? null) !== JSON.stringify(next.accounting ?? null)
  if (dataChanged) return true
  if (previous.version === next.version) return false
  // A version bump from hide/restore only changes tab visibility, not workbook data.
  return sameCategoryIds(previous.general.inventoryHiddenCategoryIds, next.general.inventoryHiddenCategoryIds)
}

export function applyRuntimeSettingsUpdate(
  current: RuntimeSettings | undefined,
  saved: Pick<RuntimeSettings, 'version' | 'general'>,
): RuntimeSettings | undefined {
  if (!current || saved.version <= current.version) return current
  return { ...current, version: saved.version, general: saved.general }
}
