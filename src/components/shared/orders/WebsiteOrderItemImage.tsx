import { Leaf, ZoomIn } from 'lucide-react'
import { useRef, useState } from 'react'

import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'

interface WebsiteOrderItemImageProps {
  images: Array<{ url: string; altText: string | null }> | undefined
  productName: string
}

/** Thumbnail that opens the product's synced website image at full size. */
export function WebsiteOrderItemImage({ images, productName }: WebsiteOrderItemImageProps) {
  const [open, setOpen] = useState(false)
  const [failed, setFailed] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const image = images?.[0]

  if (!image || failed) {
    return (
      <div aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-lg border border-border bg-background text-text-secondary">
        <Leaf className="size-5" />
      </div>
    )
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen(true)}
        className="group relative size-10 shrink-0 overflow-hidden rounded-lg border border-border bg-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
        aria-label={`View larger image of ${productName}`}
      >
        <img
          src={image.url}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
        <span aria-hidden="true" className="absolute inset-0 grid place-items-center bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          <ZoomIn className="size-4" />
        </span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl" onCloseAutoFocus={(event) => { event.preventDefault(); trigger.current?.focus() }}>
          <DialogTitle>{productName}</DialogTitle>
          <DialogDescription>Product image supplied by the website.</DialogDescription>
          <img src={image.url} alt={image.altText || productName} className="max-h-[70vh] w-full rounded-lg border border-border object-contain" />
        </DialogContent>
      </Dialog>
    </>
  )
}
