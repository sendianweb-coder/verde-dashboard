// Prepares a large .xlsx for the existing 10 MB upload endpoint by removing
// embedded media in a Web Worker. Small workbooks are uploaded unchanged.

import type { StripWorkbookResult } from './stripWorkbookMedia'

export const WORKBOOK_UPLOAD_LIMIT_BYTES = 10 * 1024 * 1024

export interface PreparedWorkbookUpload {
  file: File
  originalBytes: number
  uploadBytes: number
  removedEntries: number
  stripped: boolean
}

interface WorkerSuccess extends StripWorkbookResult {
  ok: true
}

interface WorkerFailure {
  ok: false
  error: string
}

const stripInWorker = (file: File): Promise<WorkerSuccess> =>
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
  if (file.size <= WORKBOOK_UPLOAD_LIMIT_BYTES) {
    return {
      file,
      originalBytes: file.size,
      uploadBytes: file.size,
      removedEntries: 0,
      stripped: false,
    }
  }

  const result = await stripInWorker(file)

  if (result.strippedBytes > WORKBOOK_UPLOAD_LIMIT_BYTES) {
    throw new Error(
      result.removedEntries === 0
        ? `This ${formatBytes(file.size)} workbook has no embedded images to remove. Save a values-only copy and try again (the upload limit is 10 MB).`
        : `The workbook is still ${formatBytes(result.strippedBytes)} after removing embedded images. The upload limit is 10 MB; save a values-only copy and try again.`,
    )
  }

  const preparedFile = new File([result.buffer], file.name, {
    type: file.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })

  return {
    file: preparedFile,
    originalBytes: result.originalBytes,
    uploadBytes: result.strippedBytes,
    removedEntries: result.removedEntries,
    stripped: true,
  }
}
