import type { ProjectActivityKind, ProjectActivityRow } from '@/types/projectHub'

/** The server accepts corrections only for these linked transfer kinds; opening counts cannot be corrected. */
export const CORRECTABLE_KINDS: ProjectActivityKind[] = ['WAREHOUSE_TO_PROJECT', 'PROJECT_TO_WAREHOUSE', 'PROJECT_TO_PROJECT']

/** Activity rows expose one transfer item per movement, so the row eventId seeds correction lines. */
export type CorrectableTransferRow = Pick<ProjectActivityRow, 'transferId' | 'kind' | 'fromProjectId' | 'toProjectId'>

export function isCorrectableTransfer(row: Pick<CorrectableTransferRow, 'transferId' | 'kind'>): boolean {
  return Boolean(row.transferId) && CORRECTABLE_KINDS.includes(row.kind)
}

/** Server expects correction endpoints to be the exact reverse of the original ones. */
export function correctionEndpoints(row: CorrectableTransferRow): { fromProjectId?: string; toProjectId?: string; correctionOfId: string } {
  if (!isCorrectableTransfer(row) || !row.transferId) throw new Error('Transfer row is not correctable')
  return {
    fromProjectId: row.toProjectId ?? undefined,
    toProjectId: row.fromProjectId ?? undefined,
    correctionOfId: row.transferId,
  }
}
