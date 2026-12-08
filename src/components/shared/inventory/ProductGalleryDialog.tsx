import { useRef, useState } from 'react'
import { AlertCircle, ChevronLeft, ChevronRight, ImageOff, ImagePlus, Loader2, Maximize2, RotateCcw, Star, Trash2, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { GALLERY_FILE_TYPES, gallerySyncLabel, MAX_GALLERY_IMAGES, type PendingGalleryFile } from '@/lib/inventoryGrid/gallery'
import { cn } from '@/lib/utils'
import type { GalleryMutationPayload, InventoryGalleryHydrationStatus, InventoryGallerySyncStatus } from '@/types/inventoryWorkbook'

export type GalleryViewImage = {
  key: string
  url: string
  attachmentId: number | null
}

type ProductGalleryDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  productName: string
  productSku: string
  images: GalleryViewImage[]
  initialImageKey?: string
  pending: PendingGalleryFile[]
  syncStatus?: InventoryGallerySyncStatus
  syncError?: string | null
  hydrationStatus?: InventoryGalleryHydrationStatus
  canEdit: boolean
  busy: boolean
  onAddFiles: (files: File[]) => void
  onRetryPending: (id: string) => void
  onRemovePending: (id: string) => void
  onMove: (key: string, direction: -1 | 1) => void
  onMakeMain: (key: string) => void
  onRemove: (key: string) => void
  onClear: () => void
  onRetrySync: () => void
  conflictIntent?: GalleryMutationPayload
  onRetryConflict?: () => void
  onDismissConflict: () => void
}

export function ProductGalleryDialog({
  open,
  onOpenChange,
  productName,
  productSku,
  images,
  initialImageKey,
  pending,
  syncStatus,
  syncError,
  hydrationStatus,
  canEdit,
  busy,
  onAddFiles,
  onRetryPending,
  onRemovePending,
  onMove,
  onMakeMain,
  onRemove,
  onClear,
  onRetrySync,
  conflictIntent,
  onRetryConflict,
  onDismissConflict,
}: ProductGalleryDialogProps) {
  const [selectedKeyState, setSelectedKeyState] = useState<string | null>(null)
  const [fit, setFit] = useState(true)
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [brokenUrls, setBrokenUrls] = useState<Set<string>>(new Set())
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Derived selection keeps the viewer stable when images are added or removed.
  const fallbackKey = initialImageKey && images.some((image) => image.key === initialImageKey)
    ? initialImageKey
    : images[0]?.key ?? null
  const selectedKey = selectedKeyState && images.some((image) => image.key === selectedKeyState) ? selectedKeyState : fallbackKey

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setSelectedKeyState(null)
      setConfirmRemove(null)
      setConfirmClear(false)
      setFit(true)
      setBrokenUrls(new Set())
    }
    onOpenChange(next)
  }

  const selected = images.find((image) => image.key === selectedKey) ?? null
  const selectedIndex = selected ? images.findIndex((image) => image.key === selected.key) : -1
  const selectedBroken = selected ? brokenUrls.has(selected.url) : false
  const total = images.length + pending.length
  const atCapacity = total >= MAX_GALLERY_IMAGES
  const status = gallerySyncLabel(syncStatus, syncError)

  const step = (offset: -1 | 1) => {
    if (images.length === 0) return
    const nextIndex = (selectedIndex + offset + images.length) % images.length
    setSelectedKeyState(images[nextIndex].key)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      step(-1)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      step(1)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="product-gallery-dialog sm:max-w-[900px]"
        onKeyDown={handleKeyDown}
      >
        <DialogHeader>
          <DialogTitle className="truncate">{productName || 'Product images'}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{productSku || 'Unsaved product'}</span>
            <span aria-hidden="true">·</span>
            <span>
              {images.length}/{MAX_GALLERY_IMAGES} images
            </span>
            {status ? <span className="text-amber-700">{status}</span> : null}
          </DialogDescription>
        </DialogHeader>

        <div className="product-gallery-viewer">
          <div className="product-gallery-stage" role="group" aria-label="Selected product image">
            {selected && !selectedBroken ? (
              <img
                src={selected.url}
                alt={`${productName || 'Product'} image ${selectedIndex + 1} of ${images.length}`}
                className={fit ? 'is-fit' : 'is-actual'}
                onError={() => setBrokenUrls((current) => new Set(current).add(selected.url))}
              />
            ) : (
              <div className="product-gallery-empty" role="img" aria-label={selectedBroken ? 'This image failed to load' : 'No product image'}>
                {selectedBroken ? <ImageOff className="size-8" aria-hidden="true" /> : <ImagePlus className="size-8" aria-hidden="true" />}
                <p>{selectedBroken ? 'This image failed to load. Its slot is kept.' : 'No images yet.'}</p>
              </div>
            )}
          </div>

          <div className="product-gallery-controls">
            <Button type="button" variant="secondary" size="sm" disabled={images.length < 2} onClick={() => step(-1)} aria-label="Previous image">
              <ChevronLeft /> Previous
            </Button>
            <Button type="button" variant="secondary" size="sm" disabled={images.length < 2} onClick={() => step(1)} aria-label="Next image">
              Next <ChevronRight />
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-pressed={fit}
              onClick={() => setFit((current) => !current)}
              title="Toggle between fit-to-area and 100% zoom"
            >
              {fit ? <Maximize2 /> : <RotateCcw />}
              {fit ? 'Fit' : '100%'}
            </Button>
            {selectedIndex >= 0 ? <span className="ml-auto text-xs text-text-secondary">{selectedIndex + 1} / {images.length}</span> : null}
          </div>
        </div>

        {images.length > 0 ? (
          <ul className="product-gallery-thumbs" aria-label="Product images in order">
            {images.map((image, index) => {
              const broken = brokenUrls.has(image.url)
              return (
                <li key={image.key}>
                  <button
                    type="button"
                    className={cn('product-gallery-thumb', image.key === selected?.key && 'is-selected')}
                    aria-current={image.key === selected?.key ? 'true' : undefined}
                    aria-label={`${index === 0 ? 'Main image' : `Image ${index + 1}`}${broken ? ', failed to load' : ''}`}
                    onClick={() => setSelectedKeyState(image.key)}
                  >
                    {broken ? <ImageOff className="size-4" aria-hidden="true" /> : <img src={image.url} alt="" loading="lazy" onError={() => setBrokenUrls((current) => new Set(current).add(image.url))} />}
                    {index === 0 ? <span className="product-gallery-main-badge">Main</span> : null}
                  </button>
                </li>
              )
            })}
          </ul>
        ) : null}

        {pending.length > 0 ? (
          <ul className="product-gallery-pending" aria-label="Uploading images">
            {pending.map((item) => (
              <li key={item.id}>
                <img src={item.previewUrl} alt="" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{item.file.name}</p>
                  <p className={cn('text-xs', item.state === 'failed' ? 'text-red-700' : 'text-text-secondary')} role={item.state === 'failed' ? 'alert' : undefined}>
                    {item.state === 'uploading' ? 'Uploading…' : item.state === 'failed' ? item.message ?? 'Upload failed.' : item.uploadId ? 'Uploaded · linking…' : 'Waiting to upload'}
                  </p>
                </div>
                {item.state === 'uploading' ? <Loader2 className="size-4 animate-spin text-text-secondary" aria-hidden="true" /> : null}
                {item.state === 'failed' && canEdit ? (
                  <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => onRetryPending(item.id)}>
                    {item.uploadId ? 'Retry link' : 'Retry'}
                  </Button>
                ) : null}
                {canEdit ? (
                  <Button type="button" variant="ghost" size="sm" disabled={busy || item.state === 'queued' || item.state === 'uploading'} onClick={() => onRemovePending(item.id)} aria-label={`Remove ${item.file.name}`}>
                    <X />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}

        {conflictIntent ? <div className="product-gallery-sync" role="status">
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1 text-sm">
            <p>The gallery changed elsewhere. Your {conflictIntent.action.toLowerCase()} request is retained, not applied. Your inventory edits are safe.</p>
            {conflictIntent.action === 'REORDER' ? <div className="product-gallery-thumbs" aria-label="Your requested image order">{conflictIntent.keys.map((key, index) => {
              const image = images.find((candidate) => candidate.key === key)
              return image ? <img key={key} className="size-10 object-cover" src={image.url} alt={`Requested image ${index + 1}`} /> : <span key={key}>Removed image</span>
            })}</div> : null}
            {!onRetryConflict ? <p>Some images have changed. Review the latest gallery and make your change again.</p> : null}
          </div>
          {onRetryConflict ? <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={onRetryConflict}>Review and apply</Button> : null}
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onDismissConflict}>Dismiss request</Button>
        </div> : null}

        {syncStatus === 'FAILED' || syncStatus === 'BLOCKED' || syncStatus === 'PENDING' ? (
          <div className="product-gallery-sync" role="status">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            <p className="flex-1 text-sm">{syncError ?? (hydrationStatus === 'UNKNOWN' ? 'The website gallery has not been verified yet.' : 'The website update did not complete.')}</p>
            {canEdit ? (
              <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={onRetrySync}>
                {syncStatus === 'BLOCKED' ? 'Verify and retry' : 'Retry website update'}
              </Button>
            ) : null}
          </div>
        ) : null}

        <div className="product-gallery-actions">
          <input
            ref={fileInputRef}
            type="file"
            accept={GALLERY_FILE_TYPES.join(',')}
            multiple
            className="sr-only"
            tabIndex={-1}
            onChange={(event) => {
              const files = Array.from(event.target.files ?? [])
              event.target.value = ''
              if (files.length > 0) onAddFiles(files)
            }}
          />
          <Button type="button" className="inventory-grid-primary" disabled={!canEdit || busy || atCapacity} onClick={() => fileInputRef.current?.click()}>
            <ImagePlus /> Add images
          </Button>
          <Button type="button" variant="secondary" size="sm" disabled={!canEdit || busy || !selected || selectedIndex <= 0} onClick={() => selected && onMove(selected.key, -1)}>
            <ChevronLeft /> Move earlier
          </Button>
          <Button type="button" variant="secondary" size="sm" disabled={!canEdit || busy || !selected || selectedIndex >= images.length - 1} onClick={() => selected && onMove(selected.key, 1)}>
            Move later <ChevronRight />
          </Button>
          <Button type="button" variant="secondary" size="sm" disabled={!canEdit || busy || !selected || selectedIndex === 0} onClick={() => selected && onMakeMain(selected.key)}>
            <Star /> Make main
          </Button>
          <span className="ml-auto flex items-center gap-2">
            {confirmClear ? (
              <>
                <span className="text-xs text-red-700">Remove every image?</span>
                <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => { setConfirmClear(false); onClear() }}>
                  Confirm remove all
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmClear(false)}>Cancel</Button>
              </>
            ) : confirmRemove ? (
              <>
                <span className="text-xs text-red-700">Remove from product?</span>
                <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => { setConfirmRemove(null); onRemove(confirmRemove) }}>
                  Confirm remove
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmRemove(null)}>Cancel</Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="inventory-grid-danger"
                  disabled={!canEdit || busy || !selected}
                  onClick={() => selected && setConfirmRemove(selected.key)}
                >
                  <Trash2 /> Remove
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!canEdit || busy || images.length === 0}
                  onClick={() => setConfirmClear(true)}
                  title="Remove every image from this product"
                >
                  Remove all
                </Button>
              </>
            )}
          </span>
        </div>

        <div className="product-gallery-footer">
          <p className="text-xs text-text-secondary">
            Changes apply immediately. The first image is the storefront image; the rest form the gallery. Removing an image only unlinks it from this product.
          </p>
          <Button type="button" variant="secondary" size="sm" onClick={() => handleOpenChange(false)}>
            Done
          </Button>
        </div>
        <span className="sr-only" aria-live="polite">
          {busy ? 'Applying image change' : `${images.length} of ${MAX_GALLERY_IMAGES} images`}
        </span>
      </DialogContent>
    </Dialog>
  )
}
