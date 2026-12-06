import { ArrowLeft, Boxes, CalendarClock, ClipboardList, Package, Printer } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'

import { PageHeader } from '@/components/layout/PageHeader'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { EmptyState } from '@/components/shared/EmptyState'
import { PageSkeleton } from '@/components/shared/PageSkeleton'
import { ProductDetailsDialog } from '@/components/shared/ProductDetailsDialog'
import { RequestItemsEditor } from '@/components/shared/RequestItemsEditor'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useCancelRequest, useRequest, useUpdateRequest } from '@/hooks/useRequests'
import { getErrorMessage } from '@/lib/errors'
import { canEditRequestItems, requestItemsEditDescription, resolveRequestItemsEditOutcome } from '@/lib/requestEdit'
import type { InternalRequestItem } from '@/types/request'

const detailDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

const detailDateTimeFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

function formatRequestDate(value: string) {
  return detailDateFormatter.format(new Date(value))
}

function formatRequestDateTime(value: string) {
  return detailDateTimeFormatter.format(new Date(value))
}

const itemIssueReasonLabels: Record<NonNullable<InternalRequestItem['issueReason']>, string> = {
  OUT_OF_STOCK: 'Out of stock',
  DAMAGED: 'Damaged',
  MISSING: 'Missing',
  OTHER: 'Other issue',
}

function formatItemQuantity(value: number | null | undefined) {
  return value == null ? '—' : value
}

function getItemIssueLabel(item: InternalRequestItem) {
  if (item.issueReason) {
    return itemIssueReasonLabels[item.issueReason]
  }

  return item.itemStatus === 'REJECTED' ? 'Rejected' : null
}

function ProductMarker({ item }: { item: InternalRequestItem }) {
  return item.product.imageUrl ? (
    <img src={item.product.imageUrl} alt={item.product.name} className="size-10 rounded-lg border border-border bg-surface object-cover" loading="lazy" />
  ) : (
    <div className="flex size-10 items-center justify-center rounded-lg border border-border bg-surface text-text-muted">
      <Package className="size-4" />
    </div>
  )
}

export function EmployeeRequestDetailPage() {
  const navigate = useNavigate()
  const { id = '' } = useParams()

  const requestQuery = useRequest(id)
  const cancelRequestMutation = useCancelRequest()
  const updateRequestMutation = useUpdateRequest()
  const [editableNotes, setEditableNotes] = useState<string | null>(null)

  if (requestQuery.isLoading) {
    return <PageSkeleton />
  }

  if (requestQuery.isError) {
    return <EmptyState title="Unable to load request" description={getErrorMessage(requestQuery.error, { context: 'load' })} />
  }

  const request = requestQuery.data

  if (!request) {
    return <EmptyState title="Request not found" description="The request could not be loaded or no longer exists." />
  }

  const currentNotes = editableNotes ?? (request.notes ?? '')

  const requestHistory = request.history ?? []
  const submittedAt = formatRequestDateTime(request.createdAt)
  const statusLabel = request.status.replace(/_/g, ' ')
  const projectDetails = [request.project.client, request.project.location, request.project.projectType].filter(Boolean).join(' / ')

  const handleCancelRequest = async () => {
    try {
      await cancelRequestMutation.mutateAsync({
        id: request.id,
      })
      toast.success('Request cancelled')
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'cancel' }))
    }
  }

  const handleUpdateNotes = async () => {
    try {
      await updateRequestMutation.mutateAsync({
        id: request.id,
        payload: { notes: currentNotes.trim() || undefined },
      })
      toast.success('Request notes updated')
      setEditableNotes(null)
    } catch (error) {
      toast.error(getErrorMessage(error, { context: 'update' }))
      throw error
    }
  }

  const handlePrint = () => {
    const cleanupPrintClass = () => {
      document.body.classList.remove('printing-request')
    }

    document.body.classList.add('printing-request')
    window.addEventListener('afterprint', cleanupPrintClass, { once: true })
    window.print()
  }

  return (
    <section className="space-y-6">
      <div className="request-screen-content">
        <PageHeader
          title="Request Detail"
          subtitle={`Submitted on ${submittedAt}`}
          action={
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="secondary" onClick={handlePrint}>
                <Printer className="h-4 w-4" />
                Print Details
              </Button>
              <Button type="button" variant="secondary" onClick={() => navigate('/employee/requests')}>
                <ArrowLeft className="h-4 w-4" />
                Back to requests
              </Button>
            </div>
          }
        />
      </div>

      <article id="request-print-content" className="request-print-document" aria-label="Printable request details">
        <header className="request-print-header">
          <h1>Request Details</h1>
          <p>Verde Group Internal Material Request</p>
        </header>

        <section className="request-print-section request-print-summary" aria-label="Request summary">
          <div>
            <span>Request No.</span>
            <strong>{request.id}</strong>
          </div>
          <div>
            <span>Date</span>
            <strong>{submittedAt}</strong>
          </div>
          <div>
            <span>Status</span>
            <strong>{statusLabel}</strong>
          </div>
          <div>
            <span>Project</span>
            <strong>{request.project.name}</strong>
          </div>
          <div>
            <span>Requester</span>
            <strong>{request.requester.name}</strong>
          </div>
        </section>

        <section className="request-print-section" aria-label="Requested items">
          <h2>Requested Items</h2>
          <table>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Items</th>
                <th scope="col">Requested</th>
                <th scope="col">Approved</th>
                <th scope="col">Fulfilled</th>
                <th scope="col">Returned</th>
                <th scope="col">Left in Stock</th>
              </tr>
            </thead>
            <tbody>
              {request.items.map((item, index) => (
                <tr key={item.id}>
                  <td>{index + 1}</td>
                  <td>
                    <div>{item.product.name}</div>
                    {getItemIssueLabel(item) ? (
                      <div className="request-print-muted">
                        {getItemIssueLabel(item)}
                        {item.issueComment ? `: ${item.issueComment}` : ''}
                      </div>
                    ) : null}
                  </td>
                  <td>{item.quantity}</td>
                  <td>{formatItemQuantity(item.approvedQuantity)}</td>
                  <td>{formatItemQuantity(item.fulfilledQuantity)}</td>
                  <td>{formatItemQuantity(item.returnedQuantity)}</td>
                  <td>{item.currentStock.availableQuantity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="request-print-section request-print-grid-section" aria-label="Request notes and approval timeline">
          <div>
            <h2>Notes</h2>
            <p className="request-print-notes">{request.notes?.trim() || 'No notes provided.'}</p>
          </div>

          <div>
            <h2>Approval Timeline</h2>
            {requestHistory.length === 0 ? (
              <p className="request-print-muted">No approval events yet.</p>
            ) : (
              <div className="request-print-timeline">
                {requestHistory.map((event, index) => (
                  <div key={event.id ?? `${event.createdAt}-${event.action}-${index}`} className="request-print-timeline-event">
                    <p>
                      <strong>{formatRequestDateTime(event.createdAt)}</strong>
                      <span>{event.action.replace(/_/g, ' ')}</span>
                      <span>by {event.actor?.name ?? 'System'}</span>
                    </p>
                    {event.comment ? <p className="request-print-muted">{event.comment}</p> : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="request-print-signatures" aria-label="Signatures">
          <div>
            <span>Requester Signature</span>
            <strong />
          </div>
          <div>
            <span>Date</span>
            <strong />
          </div>
          <div>
            <span>Approved By</span>
            <strong />
          </div>
          <div>
            <span>Date</span>
            <strong />
          </div>
        </section>

        <footer className="request-print-footer">
          <span>Generated from Verde Support</span>
          <span>Verde Group - Qatar</span>
        </footer>
      </article>

      <section className="request-screen-content rounded-xl border border-border bg-surface-raised p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <ClipboardList className="size-4 text-brand-600" />
              <h2 className="text-lg font-semibold text-text-primary">Request summary</h2>
            </div>
            <p className="mt-1 text-sm text-text-secondary">Project, status, and request timing for this material request.</p>
          </div>
          <StatusBadge status={request.status} />
        </div>

        <dl className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-lg border border-border bg-background p-3 md:col-span-2">
            <dt className="text-sm text-text-secondary">Project</dt>
            <dd className="mt-1 text-sm font-medium text-text-primary">{request.project.name}</dd>
            {projectDetails ? <p className="mt-1 text-xs text-text-muted">{projectDetails}</p> : null}
          </div>
          <div className="rounded-lg border border-border bg-background p-3">
            <dt className="flex items-center gap-1.5 text-sm text-text-secondary">
              <CalendarClock className="size-3.5" />
              Submitted
            </dt>
            <dd className="mt-1 text-sm font-medium tabular-nums text-text-primary">{formatRequestDate(request.createdAt)}</dd>
          </div>
          <div className="rounded-lg border border-border bg-background p-3">
            <dt className="text-sm text-text-secondary">Request ID</dt>
            <dd className="mt-1 truncate text-sm font-medium tabular-nums text-text-primary">{request.id}</dd>
          </div>
        </dl>

        {request.project.description ? <p className="mt-4 rounded-lg border border-border bg-background px-3 py-2 text-sm text-text-secondary">{request.project.description}</p> : null}

        {request.status === 'PENDING' ? (
          <div className="mt-4 space-y-2">
            <label htmlFor="request-notes" className="text-sm font-medium text-text-primary">
              Notes
            </label>
            <Input
              id="request-notes"
              value={currentNotes}
              onChange={(event) => setEditableNotes(event.target.value)}
              placeholder="Add or update notes"
            />
            <div className="flex justify-end">
              <ConfirmDialog
                title="Save request notes"
                description="Update notes for this pending request?"
                confirmLabel="Save notes"
                isLoading={updateRequestMutation.isPending}
                onConfirm={handleUpdateNotes}
                trigger={
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={updateRequestMutation.isPending || currentNotes.trim() === (request.notes ?? '').trim()}
                  >
                    Save Notes
                  </Button>
                }
              />
            </div>
          </div>
        ) : request.notes ? (
          <p className="mt-4 rounded-lg border border-border bg-background px-3 py-2 text-sm text-text-secondary">{request.notes}</p>
        ) : null}
      </section>

      <section className="request-screen-content rounded-xl border border-border bg-surface-raised p-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-text-primary">Requested items</h2>
            <p className="text-sm text-text-secondary">Products and quantities submitted for this request.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex w-fit items-center gap-1 rounded-lg border border-border bg-background px-2 py-1 text-xs font-medium tabular-nums text-text-secondary">
              <Boxes className="size-3.5" />
              {request.summary?.itemCount ?? request.items.length} items / {request.summary?.totalRequestedQuantity ?? request.items.reduce((total, item) => total + item.quantity, 0)} units
            </span>
            {canEditRequestItems(request.status) ? (
              <RequestItemsEditor
                request={request}
                mode="requester"
                trigger={
                  <Button type="button" variant="secondary" size="sm">
                    Edit Items
                  </Button>
                }
              />
            ) : null}
          </div>
        </div>

        {request.status === 'APPROVED' || request.status === 'REJECTED' || request.status === 'CANCELED' ? (
          <p className="mt-4 rounded-lg border border-warning bg-pending-bg px-3 py-2 text-sm text-pending-text">
            {requestItemsEditDescription[resolveRequestItemsEditOutcome(request.status, 'requester')]}
          </p>
        ) : null}

        <div className="mt-4 divide-y divide-border overflow-hidden rounded-lg border border-border bg-background">
          {request.items.map((item) => (
            <article key={item.id} className="grid gap-3 px-3 py-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
              <div className="min-w-0">
                <ProductDetailsDialog
                  productId={item.product.id}
                  trigger={
                    <button
                      type="button"
                      className="flex min-w-0 gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
                      aria-label={`View details for ${item.product.name}`}
                    >
                      <ProductMarker item={item} />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-text-primary">{item.product.name}</span>
                        <span className="block text-xs text-text-muted">SKU {item.product.sku || 'N/A'}</span>
                      </span>
                    </button>
                  }
                />
                {getItemIssueLabel(item) ? (
                  <p className="mt-1 text-xs font-medium text-error">
                    {getItemIssueLabel(item)}
                    {item.issueComment ? `: ${item.issueComment}` : ''}
                  </p>
                ) : null}
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-right sm:min-w-[360px] sm:grid-cols-5">
                <div>
                  <dt className="text-xs text-text-muted">Requested</dt>
                  <dd className="text-sm font-medium tabular-nums text-text-primary">{item.quantity}</dd>
                </div>
                <div>
                  <dt className="text-xs text-text-muted">Approved</dt>
                  <dd className="text-sm font-medium tabular-nums text-text-primary">{formatItemQuantity(item.approvedQuantity)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-text-muted">Fulfilled</dt>
                  <dd className="text-sm font-medium tabular-nums text-text-primary">{formatItemQuantity(item.fulfilledQuantity)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-text-muted">Returned</dt>
                  <dd className="text-sm font-medium tabular-nums text-text-primary">{formatItemQuantity(item.returnedQuantity)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-text-muted">Left in Stock</dt>
                  <dd className="text-sm font-medium tabular-nums text-text-primary">{item.currentStock.availableQuantity}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      </section>

      <section className="request-screen-content rounded-xl border border-border bg-surface-raised p-5">
        <h2 className="text-lg font-semibold text-text-primary">Approval timeline</h2>
        <div className="mt-4 space-y-3">
          {requestHistory.length === 0 ? (
            <p className="text-sm text-text-secondary">No approval events yet.</p>
          ) : (
            requestHistory.map((event, index) => (
              <article key={event.id ?? `${event.createdAt}-${event.action}-${index}`} className="rounded-lg border border-border bg-background p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-text-primary">
                    {event.actor?.name ?? 'System'} - {event.action.replace(/_/g, ' ')}
                  </p>
                  <p className="text-xs tabular-nums text-text-muted">{formatRequestDateTime(event.createdAt)}</p>
                </div>
                {event.comment ? <p className="mt-1 text-sm text-text-secondary">{event.comment}</p> : null}
              </article>
            ))
          )}
        </div>
      </section>

      {request.status === 'PENDING' || request.status === 'APPROVED' ? (
        <div className="request-screen-content flex justify-end">
          <ConfirmDialog
            title="Cancel request"
            description="Are you sure you want to cancel this request?"
            confirmLabel="Yes, cancel request"
            variant="destructive"
            isLoading={cancelRequestMutation.isPending}
            onConfirm={handleCancelRequest}
            trigger={
              <Button type="button" variant="destructive">
                Cancel Request
              </Button>
            }
          />
        </div>
      ) : null}
    </section>
  )
}
