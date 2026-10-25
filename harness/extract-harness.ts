// Node verification harness for extractWorkbookMedia — proves the extraction
// logic against the real 386 MB nursery workbook (floating pictures AND the
// Excel 365 in-cell rich-value images) without any browser API.
// Run: node --experimental-strip-types harness/extract-harness.ts <path.xlsx>
// (Node 26 strips types by default; flag kept for older runtimes.)

import { readFile } from 'node:fs/promises'
import { extractWorkbookMedia } from '../src/lib/inventoryGrid/import/extractWorkbookMedia.ts'
import assert from 'node:assert/strict'

const path = process.argv.filter((arg) => !arg.startsWith('--'))[2] ?? process.argv[2]
if (!path) {
  console.error('usage: node harness/extract-harness.ts <workbook.xlsx>')
  process.exit(1)
}

const bytes = await readFile(path)
const result = await extractWorkbookMedia(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))

const bySheet = new Map<number, number>()
for (const image of result.images) {
  for (const assignment of image.assignments) {
    bySheet.set(assignment.sheetIndex, (bySheet.get(assignment.sheetIndex) ?? 0) + 1)
  }
}

console.log(JSON.stringify({
  originalBytes: result.originalBytes,
  strippedBytes: result.strippedBytes,
  removedEntries: result.removedEntries,
  uniqueImages: result.images.length,
  totalAssignments: [...bySheet.values()].reduce((sum, count) => sum + count, 0),
  ignoredAnchors: result.ignoredAnchors,
  unreadableImages: result.unreadableImages,
  assignmentsBySheet: Object.fromEntries([...bySheet.entries()].sort((a, b) => a[0] - b[0])),
  fingerprintsUnique: new Set(result.images.map((image) => image.fingerprint)).size,
}, null, 2))

// Structural assertions grounded in the inspected real workbook (big mode
// only; run with --fixture=big against the 386 MB nursery workbook).
const bigFixture = process.argv.includes('--fixture=big')
if (bigFixture) {
  assert.equal(result.strippedBytes < 1024 * 1024, true, 'stripped workbook must be well under 1 MB')
  assert.ok(result.images.length > 800, `expected 800+ unique images, got ${result.images.length}`)
  assert.ok(new Set(result.images.map((image) => image.fingerprint)).size === result.images.length, 'fingerprints must be unique')
  assert.ok(result.ignoredAnchors > 0, 'the decorative shapes must be ignored')

  // Showroom Indoor Plants is the 9th sheet (index 8) in workbook order.
  const showroom = bySheet.get(8) ?? 0
  assert.ok(showroom >= 46, `expected the 46+ in-cell Showroom images, got ${showroom} on sheet 8`)
} else {
  assert.ok(result.images.length > 0, 'small fixture must contain at least one image')
  assert.ok([...bySheet.values()].every((count) => count > 0), 'every sheet with products must have image assignments')
}

console.error('extract-harness: all assertions passed')
