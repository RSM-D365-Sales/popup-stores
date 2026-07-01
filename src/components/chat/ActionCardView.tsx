import { useNavigate } from 'react-router-dom'
import type { ChatMessage } from '../../models/chat'
import { DIRECTION_LABEL } from '../../models/operations'
import { money, moneyCents, units } from '../../lib/format'

interface Props {
  message: ChatMessage
  onConfirm: (messageId: string) => void
}

/** Renders the right action card for a chat message based on its kind. */
export function ActionCardView({ message, onConfirm }: Props) {
  const card = message.card
  if (!card) return null
  if (card.kind === 'allocation')
    return <AllocationCardView message={message} onConfirm={onConfirm} />
  if (card.kind === 'sale')
    return <SaleCardView message={message} onConfirm={onConfirm} />
  if (card.kind === 'return')
    return <ReturnCardView message={message} onConfirm={onConfirm} />
  return <ReceiveCardView message={message} onConfirm={onConfirm} />
}

function AllocationCardView({ message, onConfirm }: Props) {
  const navigate = useNavigate()
  const card = message.card!
  if (card.kind !== 'allocation') return null

  return (
    <div className={`draft-card draft-card--${card.status}`}>
      <div className="draft-card__head">
        <span className="eyebrow">Proposed allocation</span>
        <span className="draft-card__season">{card.lineCount} styles</span>
      </div>
      <div className="draft-card__partner">{card.eventName}</div>
      <div className="draft-card__stats numeric">
        <span>{units(card.totalUnits)} units</span>
        <span className="dot">·</span>
        <span>{money(card.totalCost)} cost</span>
        <span className="dot">·</span>
        <span>{money(card.totalRetail)} retail</span>
      </div>
      <div className="draft-card__econ muted">from {card.sourceLabel}</div>
      {card.shortfallCount > 0 && card.status !== 'created' && (
        <div className="draft-card__warn">
          ⚠ {card.shortfallCount} line{card.shortfallCount === 1 ? '' : 's'} exceed DC
          on-hand — review in the allocator.
        </div>
      )}

      {card.status === 'created' ? (
        <div className="draft-card__done">
          ✓ Reserved &amp; stocked — transfer{' '}
          <strong className="numeric">{card.transferOrderNumber}</strong> created (DC →{' '}
          {card.eventName}).
        </div>
      ) : card.status === 'submitting' ? (
        <div className="draft-card__pending">
          <span className="mini-spinner" /> Reserving stock &amp; creating transfer…
        </div>
      ) : (
        <>
          {card.status === 'error' && (
            <div className="draft-card__error">{card.error}</div>
          )}
          <div className="draft-card__actions">
            <button
              className="btn btn--ghost btn--sm"
              onClick={() => navigate(`/new/${card.eventId}`)}
            >
              Open in allocator
            </button>
            <button
              className="btn btn--accent btn--sm"
              onClick={() => onConfirm(message.id)}
            >
              {card.status === 'error' ? 'Retry' : 'Confirm & stock'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function SaleCardView({ message, onConfirm }: Props) {
  const card = message.card!
  if (card.kind !== 'sale') return null

  return (
    <div className={`draft-card draft-card--${card.status}`}>
      <div className="draft-card__head">
        <span className="eyebrow">Record sale</span>
        <span className="draft-card__season">
          {card.discountPct ? `−${card.discountPct}%` : 'Full price'}
        </span>
      </div>
      <div className="draft-card__partner">{card.styleName}</div>
      <div className="draft-card__stats numeric">
        <span>{units(card.units)} units</span>
        <span className="dot">·</span>
        <span>{moneyCents(card.unitPrice)} ea</span>
        <span className="dot">·</span>
        <span>{card.eventName}</span>
      </div>
      <div className="draft-card__econ numeric">
        Sale value <strong>{money(card.saleValue)}</strong>
      </div>

      {card.status === 'created' ? (
        <div className="draft-card__done">
          ✓ Recorded {units(card.units)} × {card.styleName} for{' '}
          <strong className="numeric">{money(card.saleValue)}</strong>. On-hand updated.
        </div>
      ) : card.status === 'submitting' ? (
        <div className="draft-card__pending">
          <span className="mini-spinner" /> Recording sale…
        </div>
      ) : (
        <>
          {card.status === 'error' && (
            <div className="draft-card__error">{card.error}</div>
          )}
          <div className="draft-card__actions">
            <button
              className="btn btn--accent btn--sm"
              style={{ flex: 1 }}
              onClick={() => onConfirm(message.id)}
            >
              {card.status === 'error' ? 'Retry' : 'Confirm sale'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function ReturnCardView({ message, onConfirm }: Props) {
  const card = message.card!
  if (card.kind !== 'return') return null

  return (
    <div className={`draft-card draft-card--${card.status}`}>
      <div className="draft-card__head">
        <span className="eyebrow">Return remaining</span>
        <span className="draft-card__season">popup → DC</span>
      </div>
      <div className="draft-card__partner">{card.eventName}</div>
      <div className="draft-card__stats numeric">
        <span>{units(card.totalUnits)} units</span>
        <span className="dot">·</span>
        <span>{money(card.totalCost)} at cost</span>
        <span className="dot">·</span>
        <span>{card.lineCount} lines</span>
      </div>

      {card.status === 'created' ? (
        <div className="draft-card__done">
          ✓ Return transfer{' '}
          <strong className="numeric">{card.transferOrderNumber}</strong> created —{' '}
          {units(card.totalUnits)} units heading back to the DC.
        </div>
      ) : card.status === 'submitting' ? (
        <div className="draft-card__pending">
          <span className="mini-spinner" /> Creating return transfer…
        </div>
      ) : (
        <>
          {card.status === 'error' && (
            <div className="draft-card__error">{card.error}</div>
          )}
          <div className="draft-card__actions">
            <button
              className="btn btn--accent btn--sm"
              style={{ flex: 1 }}
              onClick={() => onConfirm(message.id)}
            >
              {card.status === 'error' ? 'Retry' : 'Confirm & return'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function ReceiveCardView({ message, onConfirm }: Props) {
  const card = message.card!
  if (card.kind !== 'receive-transfer') return null

  return (
    <div className={`draft-card draft-card--${card.status}`}>
      <div className="draft-card__head">
        <span className="eyebrow">Pick &amp; receive</span>
        <span className="draft-card__season">{DIRECTION_LABEL[card.direction]}</span>
      </div>
      <div className="draft-card__partner">{card.transferId}</div>
      <div className="draft-card__stats numeric">
        <span>{card.eventName}</span>
        <span className="dot">·</span>
        <span>{units(card.totalUnits)} units</span>
      </div>

      {card.status === 'created' ? (
        <div className="draft-card__done">✓ Received {card.transferId}.</div>
      ) : card.status === 'submitting' ? (
        <div className="draft-card__pending">
          <span className="mini-spinner" /> Receiving…
        </div>
      ) : (
        <div className="draft-card__actions">
          <button
            className="btn btn--accent btn--sm"
            style={{ flex: 1 }}
            onClick={() => onConfirm(message.id)}
          >
            {card.status === 'error' ? 'Retry' : 'Pick & receive'}
          </button>
        </div>
      )}
    </div>
  )
}
