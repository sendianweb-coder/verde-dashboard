// Browser-side workbook media extraction: pull embedded product photos out of
// an .xlsx BEFORE stripping them, so the same upload flow can also attach
// them to the imported products.
//
// Handles the two ways Excel embeds images in nursery workbooks:
//  1. Floating pictures anchored over a cell (`twoCellAnchor`/`oneCellAnchor`
//     with `<xdr:pic>` + `a:blip r:embed`) — matched to the anchor row.
//  2. Excel 365 "Place in Cell" images (in-cell rich values: `vm="N"` cell
//     attribute → xl/metadata.xml → xl/richData → media part). ExcelJS cannot
//     see these at all — the raw XML must be read, which is exactly why the
//     extraction lives in the browser worker.
//
// Shapes/text boxes, charts, headers/footers and other non-picture anchors are
// ignored. Duplicate images (same bytes, any number of positions) share one
// fingerprint and are uploaded once; the server ledger dedupes across jobs.

import { unzip, zip } from 'fflate'

export interface ExtractedImageAssignment {
  sheetIndex: number
  rowIndex: number
  /** 1-based Excel column the image is anchored to / placed in. */
  columnIndex: number
}

const columnLettersToIndex = (letters: string): number => {
  let index = 0
  for (const character of letters.toUpperCase()) {
    index = index * 26 + (character.charCodeAt(0) - 64)
  }
  return index
}

export interface ExtractedImage {
  fingerprint: string
  mediaName: string
  bytes: Uint8Array
  assignments: ExtractedImageAssignment[]
}

export interface ExtractWorkbookMediaResult {
  buffer: ArrayBuffer
  originalBytes: number
  strippedBytes: number
  removedEntries: number
  images: ExtractedImage[]
  ignoredAnchors: number
  unreadableImages: number
}

const REMOVED_PREFIXES = ['xl/media/', 'xl/drawings/', 'xl/worksheets/_rels/']
const STRIP_EXTENSIONS = /^(?:png|jpe?g|gif|emf|wmf|bmp|tiff?|svg)$/i
// Only formats the browser can actually decode for re-compression.
const EXTRACTABLE_EXTENSIONS = /^(?:png|jpe?g|gif|webp)$/i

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
    (element, extension: string) => (STRIP_EXTENSIONS.test(extension) ? '' : element),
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

const relsTargetMap = (relsXml: string) => {
  const map = new Map<string, string>()
  for (const match of relsXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = match[0].match(/\bId="([^"]+)"/)?.[1]
    const target = match[0].match(/\bTarget="([^"]+)"/)?.[1]
    if (id && target) {
      map.set(id, target)
    }
  }
  return map
}

const normalizePath = (target: string, baseDirectory: string) => {
  const cleaned = target.replace(/^\//, '')
  if (cleaned.startsWith('xl/')) {
    return cleaned
  }
  const segments = `${baseDirectory}/${cleaned}`.split('/')
  const resolved: string[] = []
  for (const segment of segments) {
    if (segment === '..') {
      resolved.pop()
    } else if (segment !== '' && segment !== '.') {
      resolved.push(segment)
    }
  }
  return resolved.join('/')
}

interface RawAnchor {
  mediaName: string
  sheetIndex: number
  rowIndex: number
  columnIndex: number
}

const collectAnchors = (
  files: Record<string, Uint8Array>,
  sheets: Array<{ index: number; path: string }>,
  decoder: TextDecoder,
  metadataXml: string,
  richValueRelXml: string,
  richValueRelsXml: string,
): { anchors: RawAnchor[]; ignoredAnchors: number; unreadableImages: number } => {
  const anchors: RawAnchor[] = []
  let ignoredAnchors = 0
  let unreadableImages = 0

  // Excel 365 in-cell images: the Nth <bk> in metadata.xml maps vm="N" to a
  // rich-value index; the Kth <rel> in richValueRel.xml is that image's rel.
  const vmToRichValue = new Map<number, number>()
  if (metadataXml) {
    let bkIndex = 0
    for (const match of metadataXml.matchAll(/<bk>[\s\S]*?<xlrd:rvb i="(\d+)"\/>[\s\S]*?<\/bk>/g)) {
      vmToRichValue.set(bkIndex, Number(match[1]))
      bkIndex += 1
    }
  }
  const richValueRels = richValueRelXml
    ? [...richValueRelXml.matchAll(/<rel\b[^>]*r:id="([^"]+)"/g)].map((match) => match[1])
    : []
  const richValueTargets = richValueRelsXml ? relsTargetMap(richValueRelsXml) : new Map<string, string>()

  for (const sheet of sheets) {
    const sheetBytes = files[sheet.path]
    if (!sheetBytes) {
      continue
    }
    const sheetXml = decoder.decode(sheetBytes)
    const sheetBase = sheet.path.replace(/[^/]+$/, '')
    const sheetRelsPath = `${sheetBase}_rels/${sheet.path.split('/').pop()}.rels`

    // Floating pictures: sheet rels → drawing parts → pic anchors.
    const sheetRelsXml = files[sheetRelsPath] ? decoder.decode(files[sheetRelsPath]) : ''
    if (sheetRelsXml) {
      for (const match of sheetRelsXml.matchAll(/<Relationship\b[^>]*>/g)) {
        const target = match[0].match(/\bTarget="([^"]+)"/)?.[1]
        if (!target || !target.toLowerCase().includes('drawing')) {
          continue
        }
        const drawingPath = normalizePath(target, sheetBase.replace(/_rels\/?$/, ''))
        const drawingBytes = files[drawingPath]
        if (!drawingBytes) {
          continue
        }
        const drawingBase = drawingPath.replace(/[^/]+$/, '')
        const drawingRelsPath = `${drawingBase}_rels/${drawingPath.split('/').pop()}.rels`
        const drawingRels = files[drawingRelsPath] ? decoder.decode(files[drawingRelsPath]) : ''
        const relMap = relsTargetMap(drawingRels)

        for (const anchorMatch of drawingBytes.length
          ? decoder
              .decode(drawingBytes)
              .matchAll(
                /<xdr:(?:twoCellAnchor|oneCellAnchor|absoluteAnchor)\b[^>]*>([\s\S]*?)<\/xdr:(?:twoCellAnchor|oneCellAnchor|absoluteAnchor)>/g,
              )
          : []) {
          const body = anchorMatch[1]
          // Only pictures: shapes/text boxes/charts are not product photos.
          if (!body.includes('<xdr:pic>')) {
            ignoredAnchors += 1
            continue
          }
          const embed = body.match(/<a:blip\b[^>]*r:embed="([^"]+)"/)?.[1]
          // colOff/rowOff sit between col and row, so match with lazy gaps.
          const fromCell = body.match(
            /<xdr:from>[\s\S]*?<xdr:col>(\d+)<\/xdr:col>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>/,
          )
          const target = embed ? relMap.get(embed) : undefined
          if (!embed || !fromCell || !target) {
            ignoredAnchors += 1
            continue
          }
          anchors.push({
            mediaName: normalizePath(target, 'xl/drawings'),
            sheetIndex: sheet.index,
            rowIndex: Number(fromCell[2]) + 1, // anchor rows are 0-based
            columnIndex: Number(fromCell[1]) + 1, // anchor columns are 0-based
          })
        }
      }
    }

    // In-cell rich-value images ("Place in Cell").
    if (vmToRichValue.size > 0 && richValueTargets.size > 0) {
      for (const match of sheetXml.matchAll(/<c\b[^>]*\bvm="(\d+)"[^>]*>/g)) {
        const richValueIndex = vmToRichValue.get(Number(match[1]))
        if (richValueIndex === undefined) {
          unreadableImages += 1 // broken/orphaned reference
          continue
        }
        const relId = richValueRels[richValueIndex]
        const target = relId ? richValueTargets.get(relId) : undefined
        const cellRef = match[0].match(/\br="([A-Z]+)(\d+)"/)
        if (!target || !cellRef) {
          unreadableImages += 1
          continue
        }
        anchors.push({
          mediaName: normalizePath(target, 'xl/richData'),
          sheetIndex: sheet.index,
          rowIndex: Number(cellRef[2]),
          columnIndex: columnLettersToIndex(cellRef[1]),
        })
      }
    }
  }

  return { anchors, ignoredAnchors, unreadableImages }
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  // fflate types its output as Uint8Array<ArrayBufferLike>; slice() produces a
  // standalone ArrayBuffer for crypto/Blob APIs (per-image copy, ≤ a few MB).
  const standalone = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  const digest = await crypto.subtle.digest('SHA-256', standalone)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function extractWorkbookMedia(input: ArrayBuffer): Promise<ExtractWorkbookMediaResult> {
  const originalBytes = input.byteLength
  const data = new Uint8Array(input)

  const files = await new Promise<Record<string, Uint8Array>>((resolve, reject) => {
    unzip(data, (error, output) => {
      if (error) {
        reject(error)
        return
      }
      resolve(output)
    })
  })

  const decoder = new TextDecoder('utf-8')
  const encoder = new TextEncoder()

  // --- extraction (before stripping) --------------------------------------
  const workbookXml = files['xl/workbook.xml'] ? decoder.decode(files['xl/workbook.xml']) : ''
  const workbookRels = files['xl/_rels/workbook.xml.rels'] ? decoder.decode(files['xl/_rels/workbook.xml.rels']) : ''
  const metadataXml = files['xl/metadata.xml'] ? decoder.decode(files['xl/metadata.xml']) : ''
  const richValueRelXml = files['xl/richData/richValueRel.xml']
    ? decoder.decode(files['xl/richData/richValueRel.xml'])
    : ''
  const richValueRelsXml = files['xl/richData/_rels/richValueRel.xml.rels']
    ? decoder.decode(files['xl/richData/_rels/richValueRel.xml.rels'])
    : ''

  // Sheet order must match the server parser: position in workbook.xml.
  const sheets: Array<{ index: number; path: string }> = []
  if (workbookXml && workbookRels) {
    const targets = relsTargetMap(workbookRels)
    for (const match of workbookXml.matchAll(/<sheet\b[^>]*>/g)) {
      const name = match[0].match(/\bname="([^"]*)"/)?.[1]
      const rId = match[0].match(/\br:id="([^"]+)"/)?.[1]
      const target = rId ? targets.get(rId) : undefined
      if (!name || !target) {
        continue
      }
      const normalized = target.replace(/^\//, '')
      sheets.push({ index: sheets.length, path: normalized.startsWith('xl/') ? normalized : `xl/${normalized}` })
    }
  }

  const { anchors, ignoredAnchors: collectIgnored, unreadableImages } = collectAnchors(
    files,
    sheets,
    decoder,
    metadataXml,
    richValueRelXml,
    richValueRelsXml,
  )

  // One image per (sheet,row): the first anchor wins; later ones are ignored.
  const rowOwner = new Map<string, RawAnchor>()
  const uniqueAnchors: RawAnchor[] = []
  let rowIgnoredAnchors = 0
  for (const anchor of anchors) {
    const rowKey = `${anchor.sheetIndex}:${anchor.rowIndex}`
    if (rowOwner.has(rowKey)) {
      rowIgnoredAnchors += 1
      continue
    }
    rowOwner.set(rowKey, anchor)
    uniqueAnchors.push(anchor)
  }
  let mediaIgnoredAnchors = 0
  let mediaUnreadableImages = 0

  // Group by media entry, hash, then merge identical bytes by fingerprint.
  const byMediaName = new Map<string, ExtractedImage>()
  for (const anchor of uniqueAnchors) {
    if (byMediaName.has(anchor.mediaName)) {
      byMediaName.get(anchor.mediaName)!.assignments.push({
        sheetIndex: anchor.sheetIndex,
        rowIndex: anchor.rowIndex,
        columnIndex: anchor.columnIndex,
      })
      continue
    }
    const bytes = files[anchor.mediaName]
    if (!bytes) {
      mediaUnreadableImages += 1
      continue
    }
    const extension = anchor.mediaName.slice(anchor.mediaName.lastIndexOf('.') + 1).toLowerCase()
    if (!EXTRACTABLE_EXTENSIONS.test(extension)) {
      mediaIgnoredAnchors += 1
      continue
    }
    byMediaName.set(anchor.mediaName, {
      fingerprint: '',
      mediaName: anchor.mediaName,
      bytes,
      assignments: [{ sheetIndex: anchor.sheetIndex, rowIndex: anchor.rowIndex, columnIndex: anchor.columnIndex }],
    })
  }

  const merged = new Map<string, ExtractedImage>()
  for (const image of byMediaName.values()) {
    const fingerprint = await sha256Hex(image.bytes)
    const existing = merged.get(fingerprint)
    if (existing) {
      existing.assignments.push(...image.assignments)
      continue
    }
    image.fingerprint = fingerprint
    merged.set(fingerprint, image)
  }
  const images = [...merged.values()]

  // --- stripping (unchanged behavior) -------------------------------------
  let removedEntries = 0
  const strippedFiles: Record<string, Uint8Array> = {}
  for (const [name, bytes] of Object.entries(files)) {
    if (isRemovedEntry(name)) {
      removedEntries += 1
      continue
    }
    strippedFiles[name] = bytes
  }

  for (const [name, bytes] of Object.entries(strippedFiles)) {
    const normalized = name.replace(/^\/+/, '')
    const lower = normalized.toLowerCase()

    if (/^xl\/worksheets\/sheet[^/]*\.xml$/i.test(normalized)) {
      strippedFiles[name] = encoder.encode(stripDrawingTags(decoder.decode(bytes)))
      continue
    }

    if (lower === '[content_types].xml') {
      strippedFiles[name] = encoder.encode(stripMediaContentTypes(decoder.decode(bytes)))
      continue
    }

    if (lower.endsWith('.rels')) {
      strippedFiles[name] = encoder.encode(stripDrawingRelationships(decoder.decode(bytes)))
    }
  }

  const output = await zipFiles(strippedFiles)
  const buffer = output.buffer.slice(output.byteOffset, output.byteOffset + output.byteLength) as ArrayBuffer

  return {
    buffer,
    originalBytes,
    strippedBytes: buffer.byteLength,
    removedEntries,
    images,
    ignoredAnchors: collectIgnored + rowIgnoredAnchors + mediaIgnoredAnchors,
    unreadableImages: unreadableImages + mediaUnreadableImages,
  }
}
