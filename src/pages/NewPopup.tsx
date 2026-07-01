import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { usePopups } from '../context/PopupInventoryContext'
import { useTransfers } from '../context/TransfersContext'
import { useConfig } from '../context/ConfigContext'
import type {
  AllocationLine,
  PopupEvent,
  ProductCategory,
  Season,
  VenueType,
} from '../models/types'
import type { TransferOrder } from '../models/operations'
import { ACCENTS } from '../data/mockData'
import { topSellers } from '../lib/aggregations'
import { resolveCategory, resolveSeason } from '../lib/agentTools'
import { parseSpreadsheet, downloadTemplate } from '../lib/excel'
import { buildLabels, seedFromString } from '../lib/shipping'
import { AllocationGrid } from '../components/AllocationGrid'
import { ShippingLabels } from '../components/ShippingLabels'
import { LoadingState } from '../components/ui/States'
import { money, units, dateLong, todayIso } from '../lib/format'

type Stage = 'event' | 'allocate' | 'submitting' | 'done'

const AS_OF = todayIso()

function slugify(s: string): string {
  return s
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 8)
}

/** Merge incoming lines into existing, summing planned units on matching ids. */
function mergeLines(existing: AllocationLine[], incoming: AllocationLine[]): AllocationLine[] {
  const map = new Map(existing.map((l) => [l.id, { ...l }]))
  for (const l of incoming) {
    const prev = map.get(l.id)
    if (prev) prev.plannedUnits += l.plannedUnits
    else map.set(l.id, { ...l })
  }
  return [...map.values()]
}

export function NewPopupPage() {
  const { eventId: routeEventId } = useParams()
  const navigate = useNavigate()
  const { loading, events, hosts, dcCatalog, eventById, inventoryFor, salesFor } =
    usePopups()
  const { addEvent, reserveAndStock } = useTransfers()
  const { config } = useConfig()

  const routeEvent = routeEventId ? eventById(routeEventId) : undefined

  const [stage, setStage] = useState<Stage>(routeEvent ? 'allocate' : 'event')
  const [draftEvent, setDraftEvent] = useState<PopupEvent | null>(routeEvent ?? null)
  const [lines, setLines] = useState<AllocationLine[]>([])
  const [result, setResult] = useState<TransferOrder | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [uploadNote, setUploadNote] = useState<string | null>(null)
  const templates = config.templates
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? '')
  const [prevEventId, setPrevEventId] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  // Event form fields (used when creating a new popup).
  const [form, setForm] = useState({
    name: '',
    venueType: 'department-store' as VenueType,
    hostId: hosts[0]?.id ?? '',
    location: '',
    startDate: AS_OF,
    endDate: AS_OF,
    salesTarget: '',
  })

  // Once a route event resolves after load, snap into the allocate stage.
  useEffect(() => {
    if (routeEvent && !draftEvent) {
      setDraftEvent(routeEvent)
      setStage('allocate')
    }
  }, [routeEvent, draftEvent])

  useEffect(() => {
    if (!form.hostId && hosts.length) setForm((f) => ({ ...f, hostId: hosts[0].id }))
  }, [hosts, form.hostId])

  const pastEvents = useMemo(
    () =>
      events.filter(
        (e) => (e.status === 'closed' || e.status === 'closing') && e.id !== draftEvent?.id,
      ),
    [events, draftEvent],
  )
  useEffect(() => {
    if (!prevEventId && pastEvents.length) setPrevEventId(pastEvents[0].id)
  }, [pastEvents, prevEventId])

  const eid = draftEvent?.id ?? 'DRAFT'

  const totals = useMemo(() => {
    let u = 0
    let cost = 0
    let retail = 0
    for (const l of lines) {
      u += l.plannedUnits
      cost += l.plannedUnits * l.unitCost
      retail += l.plannedUnits * l.retailPrice
    }
    return { u, cost, retail }
  }, [lines])

  function continueToAllocation() {
    const name = form.name.trim() || 'Untitled Popup'
    const base = slugify(name) || 'POPUP'
    const taken = new Set(events.map((e) => e.id))
    let id = `POP-${base}`
    for (let n = 2; taken.has(id); n++) id = `POP-${base}-${n}`
    const accent = ACCENTS[base.length % ACCENTS.length]
    const host = form.venueType === 'department-store' ? form.hostId : undefined
    const event: PopupEvent = {
      id,
      name,
      venueType: form.venueType,
      hostId: host,
      location: form.location.trim() || 'Location TBD',
      startDate: form.startDate,
      endDate: form.endDate,
      status: 'planning',
      virtualWarehouseId: `POP-${base}`,
      sourceDcWarehouseId: config.connection.mainDcWarehouseId,
      accent,
      salesTarget: form.salesTarget ? Number(form.salesTarget) : undefined,
    }
    setDraftEvent(event)
    setStage('allocate')
  }

  function buildFromSeeds(
    seeds: Array<{ itemNumber: string; plannedUnits: number }>,
    source: AllocationLine['source'],
  ): AllocationLine[] {
    const out: AllocationLine[] = []
    for (const seed of seeds) {
      const c = dcCatalog.find(
        (x) => x.itemNumber.toLowerCase() === seed.itemNumber.toLowerCase(),
      )
      if (!c) continue
      out.push({
        id: `${eid}-${c.itemNumber}`,
        eventId: eid,
        itemNumber: c.itemNumber,
        styleName: c.styleName,
        category: c.category,
        season: c.season,
        variant: c.variant,
        unitCost: c.unitCost,
        retailPrice: c.retailPrice,
        plannedUnits: Math.max(0, Math.round(seed.plannedUnits)),
        dcOnHand: c.dcOnHand,
        source,
      })
    }
    return out
  }

  function loadTemplate() {
    const t = templates.find((x) => x.id === templateId)
    if (!t) return
    const incoming = buildFromSeeds(
      t.lines.map((l) => ({ itemNumber: l.itemNumber, plannedUnits: l.plannedUnits })),
      'template',
    )
    setLines((prev) => mergeLines(prev, incoming))
    setUploadNote(`Loaded ${incoming.length} styles from "${t.name}".`)
  }

  function seedFromPrevious() {
    const prev = events.find((e) => e.id === prevEventId)
    if (!prev) return
    const sellers = topSellers(inventoryFor(prev.id), salesFor(prev.id))
    const incoming = buildFromSeeds(
      sellers.map((s) => ({ itemNumber: s.itemNumber, plannedUnits: s.soldUnits })),
      'previous-event',
    )
    setLines((prev2) => mergeLines(prev2, incoming))
    setUploadNote(
      `Seeded ${incoming.length} styles from ${prev.name}'s top sellers (planned = units they sold).`,
    )
  }

  async function handleFile(file: File) {
    setError(null)
    try {
      const rows = await parseSpreadsheet(file)
      let unknown = 0
      let errors = 0
      const incoming: AllocationLine[] = []
      for (const row of rows) {
        if (row.rowError) {
          errors++
          continue
        }
        const c = dcCatalog.find(
          (x) => x.itemNumber.toLowerCase() === row.itemNumber.toLowerCase(),
        )
        if (!c) unknown++
        const category =
          resolveCategory(row.category) ?? c?.category ?? ('Accessories' as ProductCategory)
        const season = resolveSeason(row.season) ?? c?.season ?? ('Summer' as Season)
        incoming.push({
          id: `${eid}-${row.itemNumber}`,
          eventId: eid,
          itemNumber: row.itemNumber,
          styleName: row.styleName || c?.styleName || row.itemNumber,
          category,
          season,
          variant: row.variant || c?.variant,
          unitCost: row.unitCost ?? c?.unitCost ?? 0,
          retailPrice: row.retailPrice ?? c?.retailPrice ?? 0,
          plannedUnits: row.units,
          dcOnHand: c?.dcOnHand ?? 0,
          source: 'excel',
        })
      }
      setLines((prev) => mergeLines(prev, incoming))
      setUploadNote(
        `Parsed ${file.name}: ${incoming.length} rows added` +
          (unknown ? `, ${unknown} unknown SKU${unknown === 1 ? '' : 's'} flagged` : '') +
          (errors ? `, ${errors} row${errors === 1 ? '' : 's'} skipped (errors)` : '') +
          '.',
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not parse that file.')
    }
  }

  async function handleConfirm() {
    if (!draftEvent) return
    const stockLines = lines.filter((l) => l.plannedUnits > 0)
    if (stockLines.length === 0) return
    setStage('submitting')
    setError(null)
    try {
      // Register the event if it was created in this flow (not a bundled one).
      if (!eventById(draftEvent.id)) addEvent(draftEvent)
      const order = await reserveAndStock(draftEvent, stockLines)
      setResult(order)
      setStage('done')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to reserve stock / create transfer.')
      setStage('allocate')
    }
  }

  if (loading) return <LoadingState label="Loading catalog…" />

  return (
    <div className="page">
      <Link to="/" className="back-link eyebrow">
        ← Popup Events
      </Link>

      <header className="page__head">
        <div>
          <div className="eyebrow">Agent workflow</div>
          <h1>New Popup · Allocate</h1>
          <p className="page__lede soft">
            Stand up a popup as a time-boxed virtual warehouse, build the allocation
            from a template, a previous event, or an Excel upload, validate it against
            DC on-hand, then reserve the stock and create the DC → popup transfer.
          </p>
        </div>
      </header>

      <Stepper stage={stage} />

      {/* Event form */}
      {stage === 'event' && (
        <section className="card panel">
          <div className="panel__head">
            <div className="eyebrow">1 · Event details</div>
          </div>
          <div className="form-grid">
            <div className="field">
              <label>Popup name</label>
              <input
                className="input"
                autoFocus
                placeholder="Vince × Nordstrom NYC · Holiday"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="field">
              <label>Venue type</label>
              <select
                className="select"
                value={form.venueType}
                onChange={(e) =>
                  setForm((f) => ({ ...f, venueType: e.target.value as VenueType }))
                }
              >
                <option value="department-store">Department store (host)</option>
                <option value="fashion-event">Fashion event</option>
                <option value="standalone">Standalone</option>
              </select>
            </div>
            {form.venueType === 'department-store' && (
              <div className="field">
                <label>Host</label>
                <select
                  className="select"
                  value={form.hostId}
                  onChange={(e) => setForm((f) => ({ ...f, hostId: e.target.value }))}
                >
                  {hosts.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="field">
              <label>Location</label>
              <input
                className="input"
                placeholder="New York, NY · 5th Ave, L2"
                value={form.location}
                onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
              />
            </div>
            <div className="field">
              <label>Start date</label>
              <input
                className="input"
                type="date"
                value={form.startDate}
                onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
              />
            </div>
            <div className="field">
              <label>End date</label>
              <input
                className="input"
                type="date"
                value={form.endDate}
                onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
              />
            </div>
            <div className="field">
              <label>Sales target ($, optional)</label>
              <input
                className="input numeric"
                type="number"
                placeholder="120000"
                value={form.salesTarget}
                onChange={(e) => setForm((f) => ({ ...f, salesTarget: e.target.value }))}
              />
            </div>
          </div>
          <div className="return-config__action">
            <button className="btn btn--accent" onClick={continueToAllocation}>
              Continue to allocation →
            </button>
          </div>
        </section>
      )}

      {/* Allocation */}
      {(stage === 'allocate' || stage === 'submitting') && draftEvent && (
        <>
          <section className="card panel">
            <div className="panel__head row spread">
              <div>
                <div className="eyebrow">Stocking · {draftEvent.name}</div>
                <div className="muted" style={{ fontSize: '0.85rem' }}>
                  {draftEvent.location} · warehouse{' '}
                  <span className="numeric">{draftEvent.virtualWarehouseId}</span> · from{' '}
                  {config.connection.mainDcName}
                </div>
              </div>
              {!routeEvent && (
                <button
                  className="btn btn--ghost btn--sm"
                  onClick={() => setStage('event')}
                >
                  ← Edit event
                </button>
              )}
            </div>

            <div className="eyebrow">2 · Build the allocation</div>
            <div className="alloc-sources">
              <div className="alloc-source">
                <div className="alloc-source__title">From template</div>
                <div className="row gap-2">
                  <select
                    className="select"
                    value={templateId}
                    disabled={templates.length === 0}
                    onChange={(e) => setTemplateId(e.target.value)}
                  >
                    {templates.length === 0 ? (
                      <option value="">No templates</option>
                    ) : (
                      templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    className="btn btn--ghost btn--sm"
                    disabled={templates.length === 0}
                    onClick={loadTemplate}
                  >
                    Load
                  </button>
                </div>
              </div>

              <div className="alloc-source">
                <div className="alloc-source__title">From a previous event</div>
                <div className="row gap-2">
                  <select
                    className="select"
                    value={prevEventId}
                    disabled={pastEvents.length === 0}
                    onChange={(e) => setPrevEventId(e.target.value)}
                  >
                    {pastEvents.length === 0 ? (
                      <option>No past events</option>
                    ) : (
                      pastEvents.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name}
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    className="btn btn--ghost btn--sm"
                    disabled={pastEvents.length === 0}
                    onClick={seedFromPrevious}
                  >
                    Seed
                  </button>
                </div>
              </div>

              <div className="alloc-source">
                <div className="alloc-source__title">From Excel / CSV</div>
                <div
                  className="alloc-drop"
                  onClick={() => fileRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    const f = e.dataTransfer.files?.[0]
                    if (f) handleFile(f)
                  }}
                >
                  <span className="alloc-drop__icon">⬆</span>
                  <span className="muted">Drop a spreadsheet or click to browse</span>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) handleFile(f)
                      e.target.value = ''
                    }}
                  />
                </div>
                <div className="row gap-2">
                  <button
                    className="btn btn--ghost btn--sm"
                    onClick={() => downloadTemplate('xlsx')}
                  >
                    Download template (.xlsx)
                  </button>
                  <button
                    className="btn btn--ghost btn--sm"
                    onClick={() => downloadTemplate('csv')}
                  >
                    .csv
                  </button>
                </div>
              </div>
            </div>

            {uploadNote && <div className="notice notice--ok">{uploadNote}</div>}
            {error && <div className="return-actions__error">{error}</div>}
          </section>

          <section className="card panel">
            <div className="panel__head row spread">
              <div>
                <div className="eyebrow">3 · Review &amp; validate</div>
                <div className="muted" style={{ fontSize: '0.85rem' }}>
                  Edit planned units inline; each line is checked against DC on-hand.
                </div>
              </div>
              {lines.length > 0 && (
                <button className="btn btn--ghost btn--sm" onClick={() => setLines([])}>
                  Clear grid
                </button>
              )}
            </div>

            <AllocationGrid
              lines={lines}
              catalog={dcCatalog}
              eventId={eid}
              onChange={setLines}
            />

            <div className="return-config__action" style={{ justifyContent: 'space-between' }}>
              <div className="soft numeric">
                In scope: <strong>{units(totals.u)}</strong> units ·{' '}
                <strong>{money(totals.cost)}</strong> at cost ·{' '}
                <strong>{money(totals.retail)}</strong> at retail
              </div>
              <button
                className="btn btn--accent"
                disabled={stage === 'submitting' || totals.u === 0}
                onClick={handleConfirm}
              >
                {stage === 'submitting'
                  ? 'Reserving & creating transfer…'
                  : 'Confirm · reserve & create transfer'}
              </button>
            </div>
          </section>
        </>
      )}

      {/* Done */}
      {stage === 'done' && result && draftEvent && (
        <>
          <SuccessPanel
            result={result}
            eventName={draftEvent.name}
            sourceDcName={config.connection.mainDcName}
            onView={() => navigate(`/event/${draftEvent.id}`)}
            onTrack={() => navigate('/transfers')}
          />
          <ShippingLabels
            labels={buildLabels({
              fromName: config.connection.mainDcName,
              fromWarehouse: result.fromWarehouseId,
              toName: draftEvent.name,
              toWarehouse: result.toWarehouseId,
              totalUnits: result.totalUnits,
              reference: result.id,
              seed: seedFromString(result.id),
              dateLabel: dateLong(result.createdAtIso),
            })}
            title="Pick list · DC → popup"
          />
        </>
      )}
    </div>
  )
}

function Stepper({ stage }: { stage: Stage }) {
  const steps = [
    { key: 'event', label: 'Event' },
    { key: 'allocate', label: 'Allocate' },
    { key: 'done', label: 'Stocked' },
  ]
  const activeStep = stage === 'event' ? 0 : stage === 'done' ? 2 : 1
  return (
    <ol className="stepper">
      {steps.map((s, i) => (
        <li
          key={s.key}
          className={`stepper__item${i <= activeStep ? ' is-done' : ''}${
            i === activeStep ? ' is-active' : ''
          }`}
        >
          <span className="stepper__num">{i + 1}</span>
          <span className="stepper__label">{s.label}</span>
        </li>
      ))}
    </ol>
  )
}

function SuccessPanel({
  result,
  eventName,
  sourceDcName,
  onView,
  onTrack,
}: {
  result: TransferOrder
  eventName: string
  sourceDcName: string
  onView: () => void
  onTrack: () => void
}) {
  return (
    <section className="card success">
      <div className="success__check">✓</div>
      <h2>Stock reserved &amp; transfer created</h2>
      <p className="soft">
        D365 {result.live ? '' : '(simulated) '}reserved the allocation at{' '}
        {sourceDcName} and created outbound transfer order{' '}
        <strong className="numeric">{result.id}</strong> to stock {eventName}.{' '}
        {result.cartons} pick-list page{result.cartons === 1 ? '' : 's'} generated below.
      </p>
      <div className="success__grid">
        <Detail label="Transfer order" value={result.id} />
        <Detail label="From (DC)" value={result.fromWarehouseId} />
        <Detail label="To (popup)" value={result.toWarehouseId} />
        <Detail label="Lines" value={String(result.lineCount)} />
        <Detail label="Units" value={units(result.totalUnits)} />
        <Detail label="Value at cost" value={money(result.totalValue)} />
      </div>
      <div className="row gap-3">
        <button className="btn" onClick={onView}>
          View the popup
        </button>
        <button className="btn btn--ghost" onClick={onTrack}>
          Track in Transfers
        </button>
      </div>
    </section>
  )
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="success__detail">
      <div className="eyebrow">{label}</div>
      <div className="numeric">{value}</div>
    </div>
  )
}
