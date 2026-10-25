/// <reference lib="webworker" />

import { extractWorkbookMedia, type ExtractedImageAssignment } from '../lib/inventoryGrid/import/extractWorkbookMedia'

interface ExtractWorkbookRequest {
  file: File
}

export interface PreparedImageEntry {
  fingerprint: string
  fileName: string
  compressedSha256: string
  assignments: ExtractedImageAssignment[]
}

interface ExtractSuccess {
  ok: true
  buffer: ArrayBuffer
  originalBytes: number
  strippedBytes: number
  removedEntries: number
  ignoredAnchors: number
  unreadableImages: number
  images: PreparedImageEntry[]
  imageBuffers: ArrayBuffer[]
}

const MAX_IMAGE_DIMENSION = 1200

const sha256Hex = async (bytes: ArrayBuffer): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

// Resize + re-encode a decoded image to a bounded JPEG. White background so
// transparent PNGs do not turn black.
const compressToJpeg = async (bytes: Uint8Array): Promise<Blob> => {
  const standalone = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  const bitmap = await createImageBitmap(new Blob([standalone]), { imageOrientation: 'from-image' })
  try {
    const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d')
    if (!context) {
      throw new Error('OffscreenCanvas 2D context unavailable')
    }
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
    context.drawImage(bitmap, 0, 0, width, height)
    return await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 })
  } finally {
    bitmap.close()
  }
}

self.onmessage = async (event: MessageEvent<ExtractWorkbookRequest>) => {
  try {
    // FileReaderSync is efficient inside a worker and avoids holding the
    // original file buffer on the main thread.
    const buffer = new FileReaderSync().readAsArrayBuffer(event.data.file)
    const extracted = await extractWorkbookMedia(buffer)

    const images: PreparedImageEntry[] = []
    const imageBuffers: ArrayBuffer[] = []

    for (const image of extracted.images) {
      try {
        const jpeg = await compressToJpeg(image.bytes)
        const compressedBytes = await jpeg.arrayBuffer()
        images.push({
          fingerprint: image.fingerprint,
          fileName: `IMG-${image.fingerprint.slice(0, 16)}.jpg`,
          compressedSha256: await sha256Hex(compressedBytes),
          assignments: image.assignments,
        })
        imageBuffers.push(compressedBytes)
      } catch {
        // Undecodable image (e.g. exotic PNG variant): skip it gracefully;
        // the product imports without a photo instead of failing the job.
        imageBuffers.push(new ArrayBuffer(0))
      }
    }

    // Drop entries whose compression failed (empty placeholder buffers).
    const success: ExtractSuccess = {
      ok: true,
      buffer: extracted.buffer,
      originalBytes: extracted.originalBytes,
      strippedBytes: extracted.strippedBytes,
      removedEntries: extracted.removedEntries,
      ignoredAnchors: extracted.ignoredAnchors,
      unreadableImages: extracted.unreadableImages,
      images: images.filter((_entry, index) => imageBuffers[index].byteLength > 0),
      imageBuffers: imageBuffers.filter((bytes) => bytes.byteLength > 0),
    }

    self.postMessage(success, [success.buffer, ...success.imageBuffers])
  } catch (error) {
    self.postMessage({
      ok: false,
      error: error instanceof Error ? error.message : 'Unable to prepare the workbook',
    })
  }
}
