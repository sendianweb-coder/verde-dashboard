// Browser-side workbook preparation: remove embedded media and drawing parts
// from an .xlsx before upload. Product photos are not used by the import, and
// they are usually the reason a nursery workbook is hundreds of megabytes.
//
// This keeps the existing server-side parser/validation pipeline intact: the
// browser uploads only the small values-only workbook.

import { unzip, zip } from 'fflate'

export interface StripWorkbookResult {
  buffer: ArrayBuffer
  originalBytes: number
  strippedBytes: number
  removedEntries: number
}

const REMOVED_PREFIXES = ['xl/media/', 'xl/drawings/', 'xl/worksheets/_rels/']
const IMAGE_EXTENSION_PATTERN = /^(?:png|jpe?g|gif|emf|wmf|bmp|tiff?|svg)$/i

const isRemovedEntry = (name: string) => {
  const normalized = name.replace(/^\/+/, '')
  return REMOVED_PREFIXES.some((prefix) => normalized.startsWith(prefix))
}

const stripDrawingTags = (xml: string): string =>
  xml
    .replace(/<drawing\b[^>]*\/>/gi, '')
    .replace(/<drawing\b[^>]*>\s*<\/drawing>/gi, '')
    .replace(/<legacyDrawing\b[^>]*\/>/gi, '')
    .replace(/<legacyDrawing\b[^>]*>\s*<\/legacyDrawing>/gi, '')
    .replace(/<picture\b[^>]*\/>/gi, '')

const stripMediaContentTypes = (xml: string): string => {
  const withoutMediaOverrides = xml.replace(
    /<Override\b[^>]*PartName="\/xl\/(?:drawings|media)\/[^"]*"[^>]*\/>/gi,
    '',
  )

  return withoutMediaOverrides.replace(
    /<Default\b[^>]*Extension="([^"]+)"[^>]*\/>/gi,
    (element, extension: string) => (IMAGE_EXTENSION_PATTERN.test(extension) ? '' : element),
  )
}

const stripDrawingRelationships = (xml: string): string =>
  xml.replace(/<Relationship\b[^>]*Target="[^"]*(?:drawings|media)[^"]*"[^>]*\/>/gi, '')

const zipFiles = (files: Record<string, Uint8Array>): Promise<Uint8Array> =>
  new Promise((resolve, reject) => {
    zip(files, { level: 6 }, (error, output) => {
      if (error) {
        reject(error)
        return
      }
      resolve(output)
    })
  })

export async function stripWorkbookMedia(input: ArrayBuffer): Promise<StripWorkbookResult> {
  const originalBytes = input.byteLength
  const data = new Uint8Array(input)

  let removedEntries = 0
  const files = await new Promise<Record<string, Uint8Array>>((resolve, reject) => {
    unzip(
      data,
      {
        filter: (file) => {
          if (isRemovedEntry(file.name)) {
            removedEntries += 1
            return false
          }
          return true
        },
      },
      (error, output) => {
        if (error) {
          reject(error)
          return
        }
        resolve(output)
      },
    )
  })

  const decoder = new TextDecoder('utf-8')
  const encoder = new TextEncoder()

  for (const [name, bytes] of Object.entries(files)) {
    const normalized = name.replace(/^\/+/, '')
    const lower = normalized.toLowerCase()

    if (/^xl\/worksheets\/sheet[^/]*\.xml$/i.test(normalized)) {
      files[name] = encoder.encode(stripDrawingTags(decoder.decode(bytes)))
      continue
    }

    if (lower === '[content_types].xml') {
      files[name] = encoder.encode(stripMediaContentTypes(decoder.decode(bytes)))
      continue
    }

    if (lower.endsWith('.rels')) {
      files[name] = encoder.encode(stripDrawingRelationships(decoder.decode(bytes)))
    }
  }

  const output = await zipFiles(files)
  const buffer = output.buffer.slice(output.byteOffset, output.byteOffset + output.byteLength) as ArrayBuffer

  return {
    buffer,
    originalBytes,
    strippedBytes: buffer.byteLength,
    removedEntries,
  }
}

// Exported for focused checks without constructing a full workbook.
export const __test = {
  isRemovedEntry,
  stripDrawingTags,
  stripMediaContentTypes,
  stripDrawingRelationships,
}
