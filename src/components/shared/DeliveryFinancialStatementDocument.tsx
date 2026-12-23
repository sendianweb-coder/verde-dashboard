import { calculateDeliveryFinancialStatement } from '@/lib/deliveryFinancialStatement'
import type { InternalRequest } from '@/types/request'

const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dateTime = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const date = (value?: string | null) => value ? dateTime.format(new Date(value)) : '—'
const value = (text?: string | null) => text?.trim() || '—'

export function DeliveryFinancialStatementDocument({ request }: { request: InternalRequest }) {
  const statement = calculateDeliveryFinancialStatement(request)
  const pickup = (request.history ?? []).find((event) => event.action === 'PICKED_UP')
  const estimated = statement.estimated

  return (
    <article id="delivery-financial-statement-print-content" className="request-print-document" aria-label="Printable delivery financial statement">
      <header className="dfs-header">
        <div><h1>Delivery Financial Statement</h1><p>Verde Group · Internal use</p></div>
        <img src="/31.png" alt="Verde logo" />
      </header>
      <dl className="dfs-summary">
        <div><dt>Request reference</dt><dd>{request.id}</dd></div>
        <div><dt>Project</dt><dd>{value(request.project.name)}</dd></div>
        <div><dt>Requested by</dt><dd>{value(request.requester.name)}</dd></div>
        <div><dt>Status</dt><dd>{request.status.replace(/_/g, ' ')}{estimated ? <span className="dfs-source">Estimated</span> : null}</dd></div>
        <div><dt>Submitted</dt><dd>{date(request.createdAt)}</dd></div>
      </dl>
      <section className="dfs-section">
        <h2>Delivery record</h2>
        <dl className="dfs-meta">
          <div><dt>Pickup / issue confirmed</dt><dd>{date(pickup?.createdAt)}</dd></div>
          <div><dt>Project location</dt><dd>{value(request.project.location)}</dd></div>
          <div><dt>Client</dt><dd>{value(request.project.client)}</dd></div>
        </dl>
        {estimated ? <p className="dfs-notice"><strong>ESTIMATED:</strong> Approved quantities are valued at the current catalogue price. Delivery has not been confirmed; these amounts are estimates, not confirmed delivery values.</p> : !statement.confirmed ? <p className="dfs-notice">Delivery has not been confirmed. Delivered quantities and amounts are shown as dashes.</p> : null}
      </section>
      <section className="dfs-section">
        <h2>{estimated ? 'Approved items and estimated gross valuation (QAR)' : 'Delivered items and gross valuation (QAR)'}</h2>
        <table className="dfs-table">
          <thead><tr><th>Item / SKU</th><th className="dfs-number">{estimated ? 'Approved qty' : 'Delivered'}</th><th className="dfs-number">Returned</th><th className="dfs-number">Cost</th><th className="dfs-number">Unit price</th><th className="dfs-number">Gross value</th></tr></thead>
          <tbody>{statement.lines.map((line) => <tr key={line.item.id}>
            <td><strong>{line.item.product.name}</strong><span className="dfs-sku">{line.item.product.sku || '—'}</span></td>
            <td className="dfs-number">{line.quantity ?? '—'}{line.quantity != null && line.item.product.unitOfMeasure ? ` ${line.item.product.unitOfMeasure}` : ''}</td>
            <td className="dfs-number">{line.returnedQuantity ?? '—'}</td>
            <td className="dfs-number">-</td>
            <td className="dfs-number">{line.quantity == null || line.unitPrice == null ? '—' : money.format(line.unitPrice)}{line.quantity != null && line.unitPrice != null && line.priceSource === 'CURRENT_CATALOGUE' ? <span className="dfs-source">{estimated ? 'Estimated: current catalogue price' : 'Legacy: current catalogue price'}</span> : null}</td>
            <td className="dfs-number">{line.grossValue == null ? '—' : `QAR ${money.format(line.grossValue)}`}</td>
          </tr>)}</tbody>
        </table>
        <div className="dfs-total"><strong>{estimated ? 'Estimated gross valuation' : 'Gross delivery valuation'}</strong><strong>{statement.total == null ? '—' : `QAR ${money.format(statement.total)}`}</strong></div>
        <p className="dfs-caveat">{estimated ? 'Estimated gross valuation based on approved quantities at current catalogue prices; not net of returns, sales, or payments. A dash means information is unavailable, not zero.' : 'Gross delivery valuation; not net of returns, sales, or payments. A dash means information is unconfirmed or unavailable, not zero.'}</p>
      </section>
      <section className="dfs-section">
        <h2>Request notes</h2>
        <p className="dfs-note">{value(request.notes)}</p>
      </section>
      <section className="dfs-signatures" aria-label="Verification signatures">
        <div><h2>Requested by / طلب بواسطة</h2><p>{value(request.requester.name)}</p><span>Signature / التوقيع</span><i /><span>Date / التاريخ</span><i /></div>
        <div><h2>Approved by / اعتمد بواسطة</h2><span>Name / الاسم</span><i /><span>Signature / التوقيع</span><i /><span>Date / التاريخ</span><i /></div>
        <div><h2>Finance verified / تم التحقق مالياً</h2><span>Name / الاسم</span><i /><span>Signature / التوقيع</span><i /><span>Date / التاريخ</span><i /></div>
      </section>
    </article>
  )
}
