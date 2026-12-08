import type { GalleryMutationPayload, GalleryMutationResponse, InventoryGalleryImage, InventoryGalleryRowState, InventoryWorkbookResponse } from '../../types/inventoryWorkbook.ts'
import { buildInventoryGridSession, type InventoryGridRow, type InventoryGridSession } from './gridAdapter.ts'

export const MAX_GALLERY_IMAGES = 5
export const GALLERY_FILE_MAX_BYTES = 5 * 1024 * 1024
export const GALLERY_FILE_TYPES: ReadonlyArray<string> = ['image/jpeg', 'image/png', 'image/webp']

export type PendingGalleryFile = {
  id: string
  file: File
  previewUrl: string
  state: 'queued' | 'uploading' | 'failed'
  message?: string
  /** Durable upload reference kept when the media uploaded but the link failed. */
  uploadId?: string
  attachmentId?: number
  operationId?: string
}

/** Persist before sending bytes, so a lost response survives a page/session reload. No file bytes are stored. */
export const prepareGalleryUploadOperation = async (
  file: File,
  actorId: string,
  candidateId: string,
  storage: Pick<Storage, 'getItem' | 'setItem'>,
) => {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  const hash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  const key = `verde-gallery-upload:${actorId}:${file.type}:${hash}`
  try {
    const id = storage.getItem(key) ?? candidateId
    storage.setItem(key, id)
    return { id, key }
  } catch {
    throw new Error('Browser storage is unavailable. Enable it before uploading so a lost response can be retried safely.')
  }
}

export type GallerySelection = { rowId: string; imageKey?: string }

export const isSupportedGalleryFile = (file: File) =>
  GALLERY_FILE_TYPES.includes(file.type) && file.size > 0 && file.size <= GALLERY_FILE_MAX_BYTES

export const galleryFileError = (file: File) =>
  isSupportedGalleryFile(file) ? null : 'Select a JPEG, PNG, or WebP image up to 5 MB.'

export const getRowGallery = (row: InventoryGridRow): InventoryGalleryRowState | null =>
  row.gallery && typeof row.gallery === 'object' ? (row.gallery as InventoryGalleryRowState) : null

export const getRowGalleryImages = (row: InventoryGridRow): InventoryGalleryImage[] => getRowGallery(row)?.images ?? []

export const galleryRemainingCapacity = (row: InventoryGridRow, pendingCount = 0) =>
  Math.max(0, MAX_GALLERY_IMAGES - getRowGalleryImages(row).length - pendingCount)

/** Move earlier/later within the canonical order. Returns null at the boundary. */
export const moveGalleryImageKeys = (
  images: readonly { key: string }[],
  key: string,
  direction: -1 | 1,
): string[] | null => {
  const index = images.findIndex((image) => image.key === key)
  const target = index + direction
  if (index < 0 || target < 0 || target >= images.length) return null

  const keys = images.map((image) => image.key)
  const [moved] = keys.splice(index, 1)
  keys.splice(target, 0, moved)
  return keys
}

/** First ordered image is the storefront main image, so "Make main" is a reorder. */
export const makeGalleryImageMainKeys = (images: readonly { key: string }[], key: string): string[] | null => {
  const index = images.findIndex((image) => image.key === key)
  if (index < 0 || index === 0) return null

  const keys = images.map((image) => image.key)
  const [moved] = keys.splice(index, 1)
  keys.unshift(moved)
  return keys
}

/**
 * Applies a gallery mutation response to a row without touching unsaved scalar
 * cell edits: only the gallery, tokens and timestamps advance.
 */
export const applyGalleryResponseToRow = (row: InventoryGridRow, response: GalleryMutationResponse): InventoryGridRow => ({
  ...row,
  gallery: response.gallery,
  imageUrl: response.gallery.images[0]?.url ?? null,
  rowToken: response.rowToken,
  baseUpdatedAt: response.updatedAt,
  updatedAt: response.updatedAt,
})

/** Keeps the baseline's scalar values and only advances the concurrency token. */
export const applyGalleryResponseToSession = (
  session: InventoryGridSession,
  rowId: string,
  response: GalleryMutationResponse,
): InventoryGridSession => {
  const base = session.baseline.get(rowId)
  if (!base) return session

  const baseline = new Map(session.baseline)
  baseline.set(rowId, { ...base, values: { ...base.values, ...('imageUrl' in base.values ? { imageUrl: response.gallery.images[0]?.url ?? null } : {}) }, rowToken: response.rowToken, baseUpdatedAt: response.updatedAt })
  return { ...session, baseline }
}

export const hasPendingGalleryWork = (pending: ReadonlyMap<string, readonly { state: string }[]>) =>
  [...pending.values()].some((items) => items.length > 0)

export const assertGalleryReloadSafe = (pending: ReadonlyMap<string, readonly { state: string }[]>, busyRows: number, discard = false) => {
  const uploading = [...pending.values()].some((items) => items.some((item) => item.state === 'queued' || item.state === 'uploading'))
  if (busyRows || uploading || !discard && hasPendingGalleryWork(pending)) throw new Error('Finish pending image work before reloading. Your image selections are retained.')
}

/** Fresh scalar baseline + metadata; retain the user's unsaved scalar values and gallery intent. */
export const reconcileGalleryConflict = (
  session: InventoryGridSession,
  row: InventoryGridRow,
  latestSession: InventoryGridSession,
  latestRow: InventoryGridRow,
  intent?: GalleryMutationPayload,
) => {
  const oldBase = session.baseline.get(row.id)
  const latestBase = latestSession.baseline.get(latestRow.id)
  if (!oldBase || !latestBase) throw new Error('The inventory row is no longer available. Reload it before continuing.')
  if (latestBase.sheetId !== oldBase.sheetId || latestBase.categoryId !== oldBase.categoryId) {
    throw new Error('This product moved to another category. Reload before trying again.')
  }
  // Save acknowledgements use session coordinates; a row-only refresh must not adopt server positions.
  const { id, sheetId, sheetName, categoryId, rowIndex, displayRowNumber } = oldBase
  const identity = { id, sheetId, sheetName, categoryId, rowIndex, displayRowNumber }
  const nextRow: InventoryGridRow = { ...latestRow, ...identity }
  for (const [field, value] of Object.entries(oldBase.values)) {
    if (field !== 'imageUrl' && row[field] !== value) nextRow[field] = row[field]
  }
  const baseline = new Map(session.baseline)
  baseline.set(row.id, { ...latestBase, ...identity })
  return { row: nextRow, session: { ...session, baseline }, intent }
}

export const recoverGalleryRow = async (
  loadWorkbook: () => Promise<InventoryWorkbookResponse>,
  getCurrent: () => { session: InventoryGridSession; row: InventoryGridRow },
  intent?: GalleryMutationPayload,
) => {
  const latest = buildInventoryGridSession(await loadWorkbook())
  const { session, row } = getCurrent() // Read after the network wait so in-flight scalar edits are retained.
  const productId = row.gallery?.productId
  const latestRow = productId ? latest.rows.find((candidate) => candidate.gallery?.productId === productId) : undefined
  if (!latestRow) throw new Error('This product is no longer available. Reload before trying again.')
  return reconcileGalleryConflict(session, row, latest, latestRow, intent)
}

export const canReapplyGalleryIntent = (intent: GalleryMutationPayload, images: readonly { key: string }[]) => {
  if (intent.action === 'REORDER') return intent.keys.length === images.length && new Set(intent.keys).size === images.length && images.every((image) => intent.keys.includes(image.key))
  if (intent.action === 'REMOVE') return images.some((image) => image.key === intent.key)
  return true
}

export const gallerySyncLabel = (syncStatus: InventoryGalleryRowState['syncStatus'] | null | undefined, syncError?: string | null): string | null => {
  if (syncError === 'Website sync is disabled in application settings.') return 'Saved in app · Website sync disabled'
  switch (syncStatus) {
    case 'FAILED':
      return 'Saved in app · Website update failed'
    case 'BLOCKED':
      return 'Saved in app · Website gallery not verified'
    case 'PENDING':
      return 'Saved in app · Website update pending'
    case 'NOT_REQUIRED':
      return 'Saved in app · Not linked to the website'
    default:
      return null
  }
}
