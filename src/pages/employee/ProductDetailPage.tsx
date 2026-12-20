import { ArrowLeft } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'

import { PageHeader } from '@/components/layout/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { PageSkeleton } from '@/components/shared/PageSkeleton'
import { ProductDetailsContent } from '@/components/shared/ProductDetailsDialog'
import { Button } from '@/components/ui/button'
import { useProduct } from '@/hooks/useProducts'
import { getErrorMessage } from '@/lib/errors'

/** Employees see the same read-only product details as the request catalog dialog. */
export function EmployeeProductDetailPage() {
  const { id = '' } = useParams()
  const productQuery = useProduct(id)

  if (productQuery.isLoading) {
    return <PageSkeleton />
  }

  if (productQuery.isError) {
    return <EmptyState title="Unable to load product" description={getErrorMessage(productQuery.error, { context: 'load' })} />
  }

  const product = productQuery.data
  if (!product) {
    return <EmptyState title="Product not found" description="The selected product could not be loaded." />
  }

  return (
    <section className="space-y-5">
      <PageHeader
        title="Product details"
        subtitle="Read-only product information."
        action={
          <Button asChild variant="outline">
            <Link to="/employee/requests/new">
              <ArrowLeft className="size-4" aria-hidden="true" />
              New request
            </Link>
          </Button>
        }
      />
      <div className="rounded-xl border border-border bg-surface-raised p-5">
        <ProductDetailsContent product={product} />
      </div>
    </section>
  )
}
