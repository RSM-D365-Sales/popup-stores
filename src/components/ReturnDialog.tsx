import { useMemo, useState } from 'react'
import type { PopupEvent, PopupInventoryLine } from '../models/types'
import type { TransferOrder } from '../models/operations'
import { useTransfers } from '../context/TransfersContext'
import { useConfig } from '../context/ConfigContext'
import { money, units } from '../lib/format'
import { CATEGORY_COLORS } from './charts/StackedBar'

interface Props {
  event: PopupEvent
  /** On-hand lines available to return. */
  lines: PopupInventoryLine[]
  onClose: () => void
  onReturned: (order: TransferOrder, full: boolean) => void
}

/**
 * Choose which styles and how many units to send back to the DC, then create
 * the return transfer order (popup → DC). Defaults to returning everything
 * on-hand; edit the per-line quantities for a partial return.
 */
export function ReturnDialog({ event, lines, onClose, onReturned }: Props) {
  const { returnRemaining } = useTransfers()
  const { config } = useConfig()
  const inStock = useMemo(() => lines.filter((l) => l.unitsOnHand > 0), [lines])

  // Default: return all on-hand for every line.
  const [qty, setQty] = useState<Record<string, number>>(() =>
    Object.fromEntries(inStock.map((l) => [l.itemNumber, l.unitsOnHand])),
  )
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const totalOnHand = inStock.reduce((s, l) => s + l.unitsOnHand, 0)
  const totalReturn = inStock.reduce((s, l) => s + (qty[l.itemNumber] ?? 0), 0)
  const returnCost = inStock.reduce(
    (s, l) => s + (qty[l.itemNumber] ?? 0) * l.unitCost,
    0,
  )
  const full = totalReturn > 0 && totalReturn === totalOnHand

  function setLineQty(itemNumber: string, value: string, max: number) {
    const n = Math.min(Math.max(0, Math.round(Number(value) || 0)), max)
    setQty((q) => ({ ...q, [itemNumber]: n }))
  }
  const setAll = (factor: number) =>
    setQty(Object.fromEntries(inStock.map((l) => [l.itemNumber, Math.round(l.unitsOnHand * factor)])))

  async function confirm() {
    if (totalReturn <= 0) return
    setSubmitting(true)
    setError(null)
    try {
      const removals = inStock
        .map((line) => ({ line, units: qty[line.itemNumber] ?? 0 }))
        .filter((r) => r.units > 0)
      const order = await returnRemaining(event, removals, { full })
      onReturned(order, full)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create the return transfer.')
      setSubmitting(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal--wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal__head">
          <div>
            <div className="eyebrow">Return to DC</div>
            <h3 style={{ marginTop: 4 }}>Send stock back from {event.name}</h3>
            <div className="muted" style={{ fontSize: '0.85rem', marginTop: 4 }}>
              Popup {event.virtualWarehouseId} → {config.connection.mainDcName} (
              {config.connection.mainDcWarehouseId})
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} title="Close">
            ✕
          </button>
        </div>

        {inStock.length === 0 ? (
          <p className="muted">Nothing on hand to return at this popup.</p>
        ) : (
          <>
            <div className="row gap-2">
              <button className="btn btn--ghost btn--sm" onClick={() => setAll(1)}>
                Return all
              </button>
              <button className="btn btn--ghost btn--sm" onClick={() => setAll(0.5)}>
                Half
              </button>
              <button className="btn btn--ghost btn--sm" onClick={() => setAll(0)}>
                None
              </button>
            </div>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Style</th>
                    <th>Category</th>
                    <th className="th-right">On-hand</th>
                    <th className="th-center">Return</th>
                  </tr>
                </thead>
                <tbody>
                  {inStock.map((l) => (
                    <tr key={l.itemNumber}>
                      <td className="td-style">
                        {l.styleName}
                        <span className="alloc-sub muted numeric"> · {l.itemNumber}</span>
                      </td>
                      <td>
                        <span className="cat-tag">
                          <span
                            className="cat-tag__dot"
                            style={{ background: CATEGORY_COLORS[l.category] }}
                          />
                          {l.category}
                        </span>
                      </td>
                      <td className="td-right numeric muted">{units(l.unitsOnHand)}</td>
                      <td className="td-center">
                        <input
                          className="input input--inline alloc-units numeric"
                          type="number"
                          min={0}
                          max={l.unitsOnHand}
                          value={qty[l.itemNumber] ?? 0}
                          onChange={(e) =>
                            setLineQty(l.itemNumber, e.target.value, l.unitsOnHand)
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="sell-preview">
              <div className="sell-preview__scope numeric">
                Returning {units(totalReturn)} of {units(totalOnHand)} units on hand ·{' '}
                {money(returnCost)} at cost
              </div>
              <div className="sell-preview__sale">
                {full ? (
                  <span>
                    <strong>Full return</strong>{' '}
                    <span className="muted">— clears the popup and moves it to closing.</span>
                  </span>
                ) : totalReturn > 0 ? (
                  <span className="muted">
                    Partial return — the popup stays {event.status}.
                  </span>
                ) : (
                  <span className="muted">Set quantities to return.</span>
                )}
              </div>
            </div>

            {error && <div className="return-actions__error">{error}</div>}

            <div className="modal__actions">
              <button className="btn btn--ghost btn--sm" onClick={onClose}>
                Cancel
              </button>
              <button
                className="btn btn--accent btn--sm"
                disabled={totalReturn <= 0 || submitting}
                onClick={confirm}
              >
                {submitting
                  ? 'Creating transfer…'
                  : `Create return transfer · ${units(totalReturn)} units`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
