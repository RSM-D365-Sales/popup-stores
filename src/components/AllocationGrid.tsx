import { useMemo, useState } from 'react'
import type { AllocationLine, DcCatalogItem } from '../models/types'
import { money, moneyCents, units } from '../lib/format'
import { CATEGORY_COLORS } from './charts/StackedBar'

interface Props {
  lines: AllocationLine[]
  catalog: DcCatalogItem[]
  eventId: string
  onChange: (lines: AllocationLine[]) => void
}

const SOURCE_LABEL: Record<AllocationLine['source'], string> = {
  template: 'Template',
  excel: 'Excel',
  'previous-event': 'Prev event',
  manual: 'Manual',
}

type RowStatus =
  | { kind: 'ok' }
  | { kind: 'shortfall'; over: number }
  | { kind: 'unknown' }
  | { kind: 'empty' }

function statusFor(line: AllocationLine, known: boolean): RowStatus {
  if (!known) return { kind: 'unknown' }
  if (line.plannedUnits <= 0) return { kind: 'empty' }
  if (line.plannedUnits > line.dcOnHand)
    return { kind: 'shortfall', over: line.plannedUnits - line.dcOnHand }
  return { kind: 'ok' }
}

/**
 * The editable allocation grid. Every source (template, previous event, Excel
 * upload, manual) lands here as typed `AllocationLine[]`; units are edited
 * inline and each row is validated against DC on-hand.
 */
export function AllocationGrid({ lines, catalog, eventId, onChange }: Props) {
  const [addSku, setAddSku] = useState('')
  const [addUnits, setAddUnits] = useState('24')

  const knownSkus = useMemo(
    () => new Set(catalog.map((c) => c.itemNumber.toLowerCase())),
    [catalog],
  )

  const totals = useMemo(() => {
    let plannedUnits = 0
    let cost = 0
    let retail = 0
    let shortfalls = 0
    let unknowns = 0
    for (const l of lines) {
      plannedUnits += l.plannedUnits
      cost += l.plannedUnits * l.unitCost
      retail += l.plannedUnits * l.retailPrice
      const known = knownSkus.has(l.itemNumber.toLowerCase())
      if (!known) unknowns++
      else if (l.plannedUnits > l.dcOnHand) shortfalls++
    }
    return { plannedUnits, cost, retail, shortfalls, unknowns }
  }, [lines, knownSkus])

  function updateUnits(id: string, value: string) {
    const n = Math.max(0, Math.round(Number(value) || 0))
    onChange(lines.map((l) => (l.id === id ? { ...l, plannedUnits: n } : l)))
  }

  function removeLine(id: string) {
    onChange(lines.filter((l) => l.id !== id))
  }

  function addLine() {
    const item = catalog.find(
      (c) => c.itemNumber.toLowerCase() === addSku.trim().toLowerCase(),
    )
    if (!item) return
    const plannedUnits = Math.max(1, Math.round(Number(addUnits) || 1))
    const id = `${eventId}-${item.itemNumber}`
    if (lines.some((l) => l.id === id)) {
      // Already present — just bump its units.
      updateUnits(
        id,
        String((lines.find((l) => l.id === id)?.plannedUnits ?? 0) + plannedUnits),
      )
    } else {
      onChange([
        ...lines,
        {
          id,
          eventId,
          itemNumber: item.itemNumber,
          styleName: item.styleName,
          category: item.category,
          season: item.season,
          variant: item.variant,
          unitCost: item.unitCost,
          retailPrice: item.retailPrice,
          plannedUnits,
          dcOnHand: item.dcOnHand,
          source: 'manual',
        },
      ])
    }
    setAddSku('')
  }

  const available = catalog.filter(
    (c) => !lines.some((l) => l.id === `${eventId}-${c.itemNumber}`),
  )

  return (
    <div className="alloc">
      <div className="table-wrap">
        <table className="table alloc-table">
          <thead>
            <tr>
              <th>Style</th>
              <th>Category</th>
              <th>Season</th>
              <th className="th-right">Unit cost</th>
              <th className="th-right">Retail</th>
              <th className="th-center">DC on-hand</th>
              <th className="th-center">Planned</th>
              <th>Status</th>
              <th aria-label="Remove"></th>
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 ? (
              <tr>
                <td colSpan={9} className="muted" style={{ textAlign: 'center', padding: 24 }}>
                  No lines yet. Seed from a template, a previous event, or an Excel
                  upload — or add styles below.
                </td>
              </tr>
            ) : (
              lines.map((l) => {
                const known = knownSkus.has(l.itemNumber.toLowerCase())
                const st = statusFor(l, known)
                return (
                  <tr key={l.id}>
                    <td className="td-style">
                      <div>{l.styleName}</div>
                      <div className="alloc-sub muted numeric">
                        {l.itemNumber}
                        {l.variant ? ` · ${l.variant}` : ''}
                        <span className={`alloc-src alloc-src--${l.source}`}>
                          {SOURCE_LABEL[l.source]}
                        </span>
                      </div>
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
                    <td className="muted">{l.season}</td>
                    <td className="td-right numeric muted">{moneyCents(l.unitCost)}</td>
                    <td className="td-right numeric">{moneyCents(l.retailPrice)}</td>
                    <td className="td-center numeric muted">
                      {known ? units(l.dcOnHand) : '—'}
                    </td>
                    <td className="td-center">
                      <input
                        className="input input--inline alloc-units numeric"
                        type="number"
                        min={0}
                        value={l.plannedUnits}
                        onChange={(e) => updateUnits(l.id, e.target.value)}
                      />
                    </td>
                    <td>
                      <StatusPill status={st} />
                    </td>
                    <td className="td-center">
                      <button
                        className="icon-btn icon-btn--danger"
                        title="Remove line"
                        onClick={() => removeLine(l.id)}
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
          {lines.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={5} className="td-style">
                  Total — {lines.length} styles
                </td>
                <td></td>
                <td className="td-center numeric">
                  <strong>{units(totals.plannedUnits)}</strong>
                </td>
                <td colSpan={2} className="numeric">
                  {money(totals.cost)} cost · {money(totals.retail)} retail
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <div className="alloc-add">
        <div className="field" style={{ flex: 2 }}>
          <label>Add a style</label>
          <input
            className="input"
            list="alloc-catalog"
            placeholder="SKU or style name…"
            value={addSku}
            onChange={(e) => setAddSku(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addLine()}
          />
          <datalist id="alloc-catalog">
            {available.map((c) => (
              <option key={c.itemNumber} value={c.itemNumber}>
                {c.styleName} · {c.season} · {units(c.dcOnHand)} on hand
              </option>
            ))}
          </datalist>
        </div>
        <div className="field" style={{ width: 100 }}>
          <label>Units</label>
          <input
            className="input numeric"
            type="number"
            min={1}
            value={addUnits}
            onChange={(e) => setAddUnits(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addLine()}
          />
        </div>
        <button
          className="btn btn--ghost btn--sm"
          disabled={
            !catalog.some(
              (c) => c.itemNumber.toLowerCase() === addSku.trim().toLowerCase(),
            )
          }
          onClick={addLine}
        >
          + Add style
        </button>
      </div>

      {(totals.shortfalls > 0 || totals.unknowns > 0) && (
        <div className="alloc-flags">
          {totals.shortfalls > 0 && (
            <span className="alloc-flag alloc-flag--warn">
              ⚠ {totals.shortfalls} line{totals.shortfalls === 1 ? '' : 's'} over DC
              on-hand
            </span>
          )}
          {totals.unknowns > 0 && (
            <span className="alloc-flag alloc-flag--bad">
              {totals.unknowns} unknown SKU{totals.unknowns === 1 ? '' : 's'} (not in DC
              catalog)
            </span>
          )}
        </div>
      )}
    </div>
  )
}

function StatusPill({ status }: { status: RowStatus }) {
  switch (status.kind) {
    case 'ok':
      return <span className="status-pill status-pill--received">In stock</span>
    case 'shortfall':
      return (
        <span className="status-pill status-pill--picking">Over by {status.over}</span>
      )
    case 'unknown':
      return <span className="status-pill status-pill--unknown">Unknown SKU</span>
    default:
      return <span className="status-pill status-pill--created">—</span>
  }
}
