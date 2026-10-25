// Prepares a large .xlsx for the existing 10 MB upload endpoint by removing
// embedded media in a Web Worker — and extracts those photos (floating +
// Excel 365 in-cell images) so the import can attach them to the new
// products. Small workbooks are uploaded unchanged but still scanned for
// embedded images.

import type { ExtractedImageAssignment } from './extractWorkbookMedia'

export interface PreparedImageUploadEntry {
  fingerprint: string
  fileName: string
  compressedSha256: string
  assignments: ExtractedImageAssignment[]
  file: File
}

export interface PreparedWorkbookUpload {
  file: File
  originalBytes: number
  uploadBytes: number
  removedEntries: number
  stripped: boolean
  images: PreparedImageUploadEntry[]
  ignoredAnchors: number
  unreadableImages: number
}

interface WorkerSuccess {
  ok: true
  buffer: ArrayBuffer
  originalBytes: number
  strippedBytes: number
  removedEntries: number
  ignoredAnchors: number
  unreadableImages: number
  images: Array<Omit<PreparedImageUploadEntry, 'file'>>
  imageBuffers: ArrayBuffer[]
}

interface WorkerFailure {
  ok: false
  error: string
}

const extractInWorker = (file: File): Promise<WorkerSuccess> =>
  new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../../../workers/workbookMediaStrip.worker.ts', import.meta.url), {
      type: 'module',
    })

    const cleanup = () => worker.terminate()

    worker.onmessage = (event: MessageEvent<WorkerSuccess | WorkerFailure>) => {
      cleanup()
      if (event.data.ok) {
        resolve(event.data)
      } else {
        reject(new Error(event.data.error))
      }
    }

    worker.onerror = (event) => {
      cleanup()
      reject(new Error(event.message || 'Unable to prepare the workbook'))
    }

    worker.postMessage({ file })
  })

export const WORKBOOK_UPLOAD_LIMIT_BYTES = 10 * 1024 * 1024

const formatBytes = (bytes: number) => {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`
  }
  return `${bytes} bytes`
}

export async function prepareWorkbookUpload(file: File): Promise<PreparedWorkbookUpload> {
  const result = await extractInWorker(file)
  const preparedFile = new File([result.buffer], file.name, { type: file.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })

  const images: PreparedImageUploadEntry[] = result.images.map((entry, index) => ({
    ...entry,
    file: new File([result.imageBuffers[index]], entry.fileName, { type: 'image/jpeg' }),
  }))

  if (preparedFile.size > WORKBOOK_UPLOAD_LIMIT_BYTES) {
    throw new Error(
      images.length > 0
        ? `The workbook is still ${formatBytes(preparedFile.size)} after removing embedded images. The upload limit is 10 MB; save a values-only copy and try again.`
        : `This ${formatBytes(result.originalBytes)} workbook has no embedded images to remove. Save a values-only copy and try again (the upload limit is 10 MB).`,
    )
  }

  return {
    file: preparedFile,
    originalBytes: result.originalBytes,
    uploadBytes: preparedFile.size,
    removedEntries: result.removedEntries,
    stripped: result.strippedBytes !== result.originalBytes,
    images,
    ignoredAnchors: result.ignoredAnchors,
    unreadableImages: result.unreadableImages,
  }
}

export { formatBytes }
