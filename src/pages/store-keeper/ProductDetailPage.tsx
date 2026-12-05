import { ProductDetailPage } from '@/pages/shared/ProductDetailPage'

export function StoreKeeperProductDetailPage() {
  return (
    <ProductDetailPage
      backPath="/store-keeper/inventory"
      requestPath="/store-keeper/requests"
      showStockAdjustment
      canEdit
      canEditCosting
    />
  )
}
