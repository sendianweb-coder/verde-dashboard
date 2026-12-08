import { useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ImageOff, ImagePlus, Upload } from 'lucide-react'

import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MAX_PRODUCT_IMAGES, moveProductImage, type ProductImageDraft } from '@/lib/productEditGallery'

export function ProductDraftPreview({ url, alt, className }: { url?: string; alt: string; className?: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  return url && failedUrl !== url ? <img src={url} alt={alt} className={`rounded-md bg-background object-contain outline outline-black/10 dark:outline-white/10 ${className ?? ''}`} onError={() => setFailedUrl(url)} /> : (
    <div className={`flex flex-col items-center justify-center gap-2 rounded-md bg-background p-3 text-center text-xs text-text-secondary ${className ?? ''}`}>
      <ImageOff className="size-6" aria-hidden="true" />{url ? 'Image unavailable · slot kept' : 'No image'}
    </div>
  )
}

type Props = {
  images: ProductImageDraft[]
  disabled: boolean
  galleryReady: boolean
  error: string | null
  uploadErrors: Record<string, string>
  uploaded: Set<string>
  uploadingId: string | null
  onChange: (images: ProductImageDraft[]) => void
  onAddFiles: (files: File[]) => void
  onRetry: (image: ProductImageDraft) => void
  onVerify: () => void
}

export function ProductEditImages({ images, disabled, galleryReady, error, uploadErrors, uploaded, uploadingId, onChange, onAddFiles, onRetry, onVerify }: Props) {
  const fileInput = useRef<HTMLInputElement>(null)
  const removeAllTrigger = useRef<HTMLButtonElement>(null)
  const urlInput = useRef<HTMLInputElement>(null)
  const [url, setUrl] = useState('')
  const [urlError, setUrlError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [clearOpen, setClearOpen] = useState(false)
  const full = images.length >= MAX_PRODUCT_IMAGES
  const locked = disabled || !galleryReady

  const addUrl = () => {
    const trimmed = url.trim()
    try {
      if (!['http:', 'https:'].includes(new URL(trimmed).protocol)) throw new Error('invalid URL')
    } catch {
      setUrlError('Enter an HTTP or HTTPS image URL.')
      urlInput.current?.focus()
      return
    }
    if (images.some((image) => image.url === trimmed)) {
      setUrlError('This image is already in the gallery.')
      urlInput.current?.focus()
      return
    }
    onChange([...images, { id: crypto.randomUUID(), url: trimmed, name: trimmed.split('/').pop() || 'Image URL' }])
    setUrl('')
    setUrlError(null)
  }

  return <div className="space-y-4">
    {!galleryReady ? <div className="rounded-lg border border-warning/40 bg-pending-bg p-4 text-sm text-pending-text">
      <p>The website gallery has not been verified. Load its full image list before making changes so existing website images stay safe.</p>
      <Button className="mt-3" variant="secondary" type="button" disabled={disabled} onClick={onVerify}>Verify website gallery</Button>
    </div> : null}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-text-secondary">{images.length} of {MAX_PRODUCT_IMAGES} images · JPEG, PNG or WebP · Up to 5 MB each</p>
      <Button ref={removeAllTrigger} type="button" variant="secondary" size="sm" disabled={locked || images.length === 0} onClick={() => setClearOpen(true)}>Remove all</Button>
    </div>
    {images.length > MAX_PRODUCT_IMAGES ? <p className="text-sm text-text-secondary">This historical gallery is kept in full. Remove images to get below the limit before adding more.</p> : null}
    <p className="text-xs text-text-secondary">Changes stay in this draft until Save. Uploads begin only when saving.</p>
    {error ? <p role="alert" className="rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error">{error}</p> : null}
    <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3" aria-label="Product gallery in order">
      {images.map((image, index) => <article key={image.id} className={`flex min-w-0 flex-col gap-2 rounded-lg border p-2 ${index === 0 ? 'border-brand-600/50' : 'border-border'}`}>
        <div className="relative">
          <ProductDraftPreview url={image.url} alt={`Product image ${index + 1}${index === 0 ? ', cover' : ''}`} className="aspect-square w-full" />
          {index === 0 ? <span className="absolute left-2 top-2 rounded bg-brand-700 px-2 py-1 text-xs font-medium text-white">Cover</span> : null}
        </div>
        <p className="break-all text-xs text-text-secondary">{image.name}</p>
        {image.file ? <p className="text-xs text-text-secondary" role="status">{uploadingId === image.id ? 'Uploading…' : uploaded.has(image.id) ? 'Uploaded · ready to save' : 'Selected · not saved'}</p> : null}
        {uploadErrors[image.id] ? <div className="text-xs text-error" role="alert"><p>{uploadErrors[image.id]}</p><Button type="button" size="sm" variant="secondary" disabled={locked} onClick={() => onRetry(image)}>Retry upload</Button></div> : null}
        <div className="mt-auto flex flex-wrap gap-1">
          {index > 0 ? <Button type="button" size="sm" variant="secondary" disabled={locked} onClick={() => onChange(moveProductImage(images, index, 0))} aria-label={`Set image ${index + 1} as cover`}>Set cover</Button> : null}
          <Button type="button" size="icon" variant="secondary" disabled={locked || index === 0} aria-label={`Move image ${index + 1} earlier`} onClick={() => onChange(moveProductImage(images, index, index - 1))}><ArrowLeft aria-hidden="true" /></Button>
          <Button type="button" size="icon" variant="secondary" disabled={locked || index === images.length - 1} aria-label={`Move image ${index + 1} later`} onClick={() => onChange(moveProductImage(images, index, index + 1))}><ArrowRight aria-hidden="true" /></Button>
          <Button type="button" size="sm" variant="ghost" className="text-error" disabled={locked} onClick={() => onChange(images.filter((entry) => entry.id !== image.id))} aria-label={`Remove image ${index + 1}`}>Remove</Button>
        </div>
      </article>)}
      {!full ? <button type="button" className={`flex min-h-48 flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-5 text-sm focus-visible:outline-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50 ${dragging ? 'border-brand-600 bg-brand-50' : 'border-border bg-background hover:bg-surface'}`} disabled={locked} onClick={() => fileInput.current?.click()}
        onDragOver={(event) => { event.preventDefault(); if (!locked) setDragging(true) }} onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); if (!locked) onAddFiles(Array.from(event.dataTransfer.files)) }}>
        <Upload className="size-7 text-text-secondary" aria-hidden="true" /><span className="font-medium">Drop images here</span><span>or browse files</span><span className="text-xs text-text-secondary">Multiple files supported</span>
      </button> : null}
    </div>
    <input ref={fileInput} type="file" multiple accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" className="sr-only" tabIndex={-1} aria-label="Choose product images" disabled={locked || full} onChange={(event) => { onAddFiles(Array.from(event.target.files ?? [])); event.target.value = '' }} />
    <details className="rounded-lg border border-border bg-background p-3">
      <summary className="cursor-pointer text-sm font-medium">Add an image URL</summary>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 basis-48"><label htmlFor="edit-gallery-url" className="mb-1 block text-sm">Image URL</label><Input ref={urlInput} id="edit-gallery-url" type="url" value={url} disabled={locked || full} onChange={(event) => { setUrl(event.target.value); setUrlError(null) }} aria-invalid={Boolean(urlError)} aria-describedby={urlError ? 'edit-gallery-url-error' : undefined} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); if (!locked && !full) addUrl() } }} /></div>
        <Button type="button" variant="secondary" disabled={locked || full} onClick={addUrl}><ImagePlus aria-hidden="true" />Add image</Button>
      </div>
      {urlError ? <p id="edit-gallery-url-error" className="mt-2 text-sm text-error">{urlError}</p> : null}
    </details>
    <ConfirmDialog open={clearOpen} onOpenChange={setClearOpen} onCloseAutoFocus={(event) => { event.preventDefault(); if (removeAllTrigger.current && !removeAllTrigger.current.disabled) removeAllTrigger.current.focus(); else document.getElementById('edit-images-heading')?.focus() }} title="Remove all images from this draft?" description="The saved gallery will not change until you save the product." variant="warning" confirmLabel="Remove all" onConfirm={() => onChange([])} />
  </div>
}
