/// <reference lib="webworker" />

import { stripWorkbookMedia } from '../lib/inventoryGrid/import/stripWorkbookMedia'

interface StripWorkbookRequest {
  file: File
}

self.onmessage = async (event: MessageEvent<StripWorkbookRequest>) => {
  try {
    // FileReaderSync is efficient inside a worker and avoids holding the
    // original file buffer on the main thread.
    const buffer = new FileReaderSync().readAsArrayBuffer(event.data.file)
    const result = await stripWorkbookMedia(buffer)
    self.postMessage(
      {
        ok: true,
        ...result,
      },
      [result.buffer],
    )
  } catch (error) {
    self.postMessage({
      ok: false,
      error: error instanceof Error ? error.message : 'Unable to prepare the workbook',
    })
  }
}
