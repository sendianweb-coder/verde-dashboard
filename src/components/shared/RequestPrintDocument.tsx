import type { ApprovalEvent, InternalRequest, InternalRequestItem, RequestReturnHistoryEvent } from '@/types/request'

type TimelineEvent =
  | (ApprovalEvent & { kind: 'approval' })
  | (RequestReturnHistoryEvent & { kind: 'return' })

const dateTimeFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

function formatDateTime(value: string) {
  return dateTimeFormatter.format(new Date(value))
}

function formatIssue(item: InternalRequestItem) {
  if (!item.issueReason) {
    return item.itemStatus === 'REJECTED' ? 'Rejected' : ''
  }

  const reason = item.issueReason.replace(/_/g, ' ').toLowerCase()
  return item.issueComment ? `${reason}: ${item.issueComment}` : reason
}

function formatStatus(status: string) {
  return status.replace(/_/g, ' ')
}

export function RequestPrintDocument({ request }: { request: InternalRequest }) {
  const timelineEvents: TimelineEvent[] = [
    ...(request.history ?? []).map((event) => ({ ...event, kind: 'approval' as const })),
    ...(request.returnHistory ?? []).map((event) => ({ ...event, kind: 'return' as const })),
  ].sort((first, second) => new Date(first.createdAt).getTime() - new Date(second.createdAt).getTime())

  return (
    <article id="request-print-content" className="request-print-document" aria-label="Printable request details">
      <header className="request-print-header">
        <div>
          <h1>Request Details</h1>
          <p>Verde Group Internal Material Request</p>
        </div>
        <img src="/31.png" alt="Verde Landscaping & Gardening" className="request-print-logo" />
      </header>

      <dl className="request-print-summary" aria-label="Request summary">
        <div>
          <dt>Request no.</dt>
          <dd>{request.id}</dd>
        </div>
        <div>
          <dt>Date</dt>
          <dd>{formatDateTime(request.createdAt)}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd><span className="request-print-status">{formatStatus(request.status)}</span></dd>
        </div>
        <div>
          <dt>Project</dt>
          <dd>{request.project.name}</dd>
        </div>
        <div>
          <dt>Requester</dt>
          <dd>{request.requester.name}</dd>
        </div>
      </dl>

      <section className="request-print-section" aria-label="Requested items">
        <h2>Requested Items</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Items</th>
              <th scope="col" className="request-print-number">Requested</th>
              <th scope="col" className="request-print-number">Approved</th>
              <th scope="col" className="request-print-number">Fulfilled</th>
              <th scope="col">Issue</th>
            </tr>
          </thead>
          <tbody>
            {request.items.map((item, index) => (
              <tr key={item.id}>
                <td className="request-print-index">{index + 1}</td>
                <td>
                  <span className="request-print-item-name">{item.product.name}</span>
                  {item.product.sku ? <span className="request-print-sku">{item.product.sku}</span> : null}
                </td>
                <td className="request-print-number">{item.quantity}</td>
                <td className="request-print-number">{item.approvedQuantity ?? '—'}</td>
                <td className="request-print-number">{item.fulfilledQuantity ?? '—'}</td>
                <td>{formatIssue(item)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="request-print-section request-print-grid-section" aria-label="Request notes and timeline">
        <div>
          <h2>Notes</h2>
          <p className="request-print-notes">{request.notes?.trim() || 'No notes provided.'}</p>
        </div>

        <div>
          <h2>Request Timeline</h2>
          {timelineEvents.length === 0 ? (
            <p className="request-print-muted">No request events yet.</p>
          ) : (
            <ol className="request-print-timeline">
              {timelineEvents.map((event, index) => (
                <li key={event.id ?? `${event.createdAt}-${event.action}-${index}`} className="request-print-timeline-event">
                  <time>{formatDateTime(event.createdAt)}</time>
                  <p>
                    <strong>{event.kind === 'return' ? 'RETURNED' : formatStatus(event.action)}</strong>
                    <span> by {event.actor?.name ?? 'System'}</span>
                  </p>
                  {event.kind === 'return' ? (
                    <p className="request-print-muted">{event.note || `Returned: ${event.items.map((item) => `${item.productName} × ${item.quantity}`).join(', ')}`}</p>
                  ) : event.comment ? <p className="request-print-muted">{event.comment}</p> : null}
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      <section className="request-print-handover" aria-label="Handover record">
        <div className="request-print-handover-column">
          <HandoverField label="Received by" arabic="استلم" />
          <HandoverField label="Name" arabic="الاسم" />
          <HandoverField label="Sign" arabic="التوقيع" />
        </div>
        <div className="request-print-handover-column">
          <HandoverField label="Salesman's name" arabic="اسم البائع" />
          <HandoverField label="Prepared by" arabic="أعد" />
          <HandoverField label="Approved by" arabic="اعتمد بواسطة" />
        </div>
        <div className="request-print-handover-column">
          <HandoverField label="Driver name" arabic="اسم السائق" />
          <HandoverField label="Driver no." arabic="رقم السائق" />
          <HandoverField label="Date" arabic="التاريخ" />
        </div>
      </section>
    </article>
  )
}

function HandoverField({ label, arabic }: { label: string; arabic: string }) {
  return (
    <div className="request-print-handover-field">
      <div className="request-print-handover-label">
        <span>{label}</span>
        <span lang="ar" dir="rtl">{arabic}</span>
      </div>
      <div className="request-print-write-line" />
    </div>
  )
}
