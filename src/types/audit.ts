export type AuditKind = 'BUSINESS' | 'SECURITY'
export type AuditOutcome = 'SUCCESS' | 'FAILURE'
export type AuditSource = 'AUDIT' | 'PRODUCT_EDIT' | 'INVENTORY_WORKBOOK_EDIT' | 'PRODUCT_WORDPRESS_SYNC'

export interface AuditLogEntry {
  id: string
  source?: AuditSource
  kind?: AuditKind
  outcome?: AuditOutcome | null
  actorId: string
  action: string
  entity: string
  entityId: string
  metadata: Record<string, unknown> | null
  createdAt: string
}
