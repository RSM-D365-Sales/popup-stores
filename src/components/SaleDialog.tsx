import { useMemo, useState } from 'react'
import type { PopupEvent, PopupInventoryLine, Sale, ShopperType } from '../models/types'
import { useTransfers } from '../context/TransfersContext'
import { money, moneyCents, units } from '../lib/format'

interface Props {
  event: PopupEvent
  /** On-hand lines available to sell. */
  lines: PopupInventoryLine[]
  onClose: () => void
  onRecorded: (sale: Sale) => void
}

/**
 * Quick per-line sale entry for a live popup. Pick a style, units, and an
 * optional discount %. Mirrors the chat `record_sale` action as a one-click UI.
 */
export function SaleDialog({ event, lines, onClose, onRecorded }: Props) {
  const { recordSale } = useTransfers()
  const inStock = useMemo(() => lines.filter((l) => l.unitsOnHand > 0), [lines])
  const [itemNumber, setItemNumber] = useState(inStock[0]?.itemNumber ?? '')
  const [qty, setQty] = useState(1)
  const [discountPct, setDiscountPct] = useState(0)
  const [shopperType, setShopperType] = useState<ShopperType>('new')
  const [emailCaptured, setEmailCaptured] = useState(true)

  const line = inStock.find((l) => l.itemNumber === itemNumber)
  const maxUnits = line?.unitsOnHand ?? 0
  const safeQty = Math.min(Math.max(1, qty), Math.max(1, maxUnits))
  const disc = Math.min(Math.max(0, discountPct), 80)
  const unitPrice = line ? Math.round(line.retailPrice * (1 - disc / 100)) : 0
  const saleValue = unitPrice * safeQty
  const cost = line ? line.unitCost * safeQty : 0
  const margin = saleValue - cost

  function confirm() {
    if (!line) return
    const sale = recordSale({
      event,
      itemNumber: line.itemNumber,
      styleName: line.styleName,
      units: safeQty,
      unitPrice,
      discountPct: disc,
      unitCost: line.unitCost,
      shopperType,
      emailCaptured,
    })
    onRecorded(sale)
    onClose()
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal__head">
          <div>
            <div className="eyebrow">Record sale</div>
            <h3 style={{ marginTop: 4 }}>Sell out of {event.name}</h3>
          </div>
          <button className="icon-btn" onClick={onClose} title="Close">
            ✕
          </button>
        </div>

        {inStock.length === 0 ? (
          <p className="muted">Nothing on hand to sell at this popup.</p>
        ) : (
          <>
            <div className="field">
              <label>Style</label>
              <select
                className="select"
                value={itemNumber}
                onChange={(e) => {
                  setItemNumber(e.target.value)
                  setQty(1)
                }}
              >
                {inStock.map((l) => (
                  <option key={l.id} value={l.itemNumber}>
                    {l.styleName} · {units(l.unitsOnHand)} on hand ·{' '}
                    {moneyCents(l.retailPrice)}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-grid">
              <div className="field">
                <label>Units (max {units(maxUnits)})</label>
                <input
                  className="input numeric"
                  type="number"
                  min={1}
                  max={maxUnits}
                  value={qty}
                  onChange={(e) => setQty(Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>Discount (%)</label>
                <input
                  className="input numeric"
                  type="number"
                  min={0}
                  max={80}
                  value={discountPct}
                  onChange={(e) => setDiscountPct(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="form-grid">
              <div className="field">
                <label>Shopper</label>
                <div className="segmented" role="tablist" aria-label="Shopper type">
                  <button
                    role="tab"
                    aria-selected={shopperType === 'new'}
                    className={`segmented__btn${shopperType === 'new' ? ' is-active' : ''}`}
                    onClick={() => setShopperType('new')}
                  >
                    New
                  </button>
                  <button
                    role="tab"
                    aria-selected={shopperType === 'returning'}
                    className={`segmented__btn${shopperType === 'returning' ? ' is-active' : ''}`}
                    onClick={() => setShopperType('returning')}
                  >
                    Returning
                  </button>
                </div>
              </div>
              <div className="field">
                <label>Lead capture</label>
                <label className="checkline">
                  <input
                    type="checkbox"
                    checked={emailCaptured}
                    onChange={(e) => setEmailCaptured(e.target.checked)}
                  />
                  <span>Email / SMS captured</span>
                </label>
              </div>
            </div>

            <div className="sell-preview">
              <div className="sell-preview__scope numeric">
                {units(safeQty)} × {moneyCents(unitPrice)}
                {disc ? ` (−${disc}%)` : ''}
              </div>
              <div className="sell-preview__sale">
                → <strong className="numeric">{money(saleValue)}</strong>{' '}
                <span className="muted numeric">· {money(margin)} margin</span>
              </div>
            </div>

            <div className="modal__actions">
              <button className="btn btn--ghost btn--sm" onClick={onClose}>
                Cancel
              </button>
              <button className="btn btn--accent btn--sm" disabled={!line} onClick={confirm}>
                Record sale · {money(saleValue)}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
