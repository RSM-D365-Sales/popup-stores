import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { usePopups } from '../context/PopupInventoryContext'
import { useTransfers } from '../context/TransfersContext'
import { useConfig } from '../context/ConfigContext'
import type { Metric, Sale } from '../models/types'
import { POPUP_STATUS_LABEL } from '../models/types'
import type { EventMetrics } from '../lib/aggregations'
import {
  money,
  moneyCents,
  moneyCompact,
  units,
  percent,
  dateRange,
  dateLong,
  todayIso,
  runProgress,
} from '../lib/format'
import { MetricToggle } from '../components/ui/MetricToggle'
import { PopupInventoryTable } from '../components/PopupInventoryTable'
import { AllocationGrid } from '../components/AllocationGrid'
import { SaleDialog } from '../components/SaleDialog'
import { ShippingLabels } from '../components/ShippingLabels'
import { BrandLogo, type Brand } from '../components/BrandLogo'
import { CATEGORY_COLORS, StackedBar } from '../components/charts/StackedBar'
import { Donut } from '../components/charts/Donut'
import { TrendChart } from '../components/charts/TrendChart'
import { LoadingState, EmptyState } from '../components/ui/States'
import { buildLabels, seedFromString } from '../lib/shipping'

const AS_OF = todayIso()
type Tab = 'dashboard' | 'inventory' | 'sales'

export function EventDetailPage() {
  const { eventId = '' } = useParams()
  const navigate = useNavigate()
  const { loading, eventById, hostById, metricsFor, inventoryFor, salesFor, allocationFor, dcCatalog } =
    usePopups()
  const { returnRemaining, setEventStatus, allocationEdits, setAllocationEdit, clearAllocationEdit } =
    useTransfers()
  const { config } = useConfig()
  const [tab, setTab] = useState<Tab>('dashboard')
  const [metric, setMetric] = useState<Metric>('value')
  const [adjusting, setAdjusting] = useState(false)
  const [showSale, setShowSale] = useState(false)
  const [banner, setBanner] = useState<string | null>(null)
  const [confirmReturn, setConfirmReturn] = useState(false)
  const [returning, setReturning] = useState(false)

  const event = eventById(eventId)
  const m = metricsFor(eventId)
  const lines = useMemo(() => inventoryFor(eventId), [inventoryFor, eventId])
  const sales = useMemo(() => salesFor(eventId), [salesFor, eventId])

  // Leave adjust mode when switching to a different event.
  useEffect(() => setAdjusting(false), [eventId])

  if (loading) return <LoadingState label="Loading event…" />
  if (!event || !m)
    return <EmptyState title="Event not found" hint="This popup isn't in the current dataset." />

  const host = hostById(event.hostId)
  const brand: Brand = host ?? { name: event.name, code: 'POP', accent: event.accent }
  const progress = runProgress(event.startDate, event.endDate, AS_OF)

  const canSell = event.status === 'live'
  const canReturn = (event.status === 'live' || event.status === 'closing') && m.onHandUnits > 0
  const canOpen = event.status === 'stocking'
  const canAdjust = event.status !== 'closed'
  const hasOverride = !!allocationEdits[event.id]
  const hasSales = m.orders > 0

  const pickLabels = buildLabels({
    fromName: config.connection.mainDcName,
    fromWarehouse: event.sourceDcWarehouseId,
    toName: event.name,
    toWarehouse: event.virtualWarehouseId,
    totalUnits: m.allocatedUnits || m.onHandUnits,
    reference: event.virtualWarehouseId,
    seed: seedFromString(event.id),
    dateLabel: dateLong(event.startDate),
  })

  async function doReturn() {
    if (!event || !m) return
    setReturning(true)
    try {
      const remaining = inventoryFor(event.id).filter((l) => l.unitsOnHand > 0)
      const order = await returnRemaining(event, remaining)
      setBanner(
        `Return transfer ${order.id} created — ${units(order.totalUnits)} units heading back to the DC. Track it in Transfers.`,
      )
      setConfirmReturn(false)
    } catch (e) {
      setBanner(e instanceof Error ? e.message : 'Failed to create the return transfer.')
    } finally {
      setReturning(false)
    }
  }

  return (
    <div className="page">
      <Link to="/" className="back-link eyebrow">
        ← Popup Events
      </Link>

      {banner && (
        <div className="notice notice--ok">
          <span>✓ {banner}</span>
          <button className="icon-btn" onClick={() => setBanner(null)} title="Dismiss">
            ✕
          </button>
        </div>
      )}

      <header className="page__head detail-head">
        <div className="row gap-4">
          <BrandLogo brand={brand} size={64} rounded={8} />
          <div>
            <div className="row gap-2" style={{ alignItems: 'center' }}>
              <h1>{event.name}</h1>
              <span className={`status-pill status-pill--${event.status}`}>
                {POPUP_STATUS_LABEL[event.status]}
              </span>
            </div>
            <p className="soft">
              {event.location} · {dateRange(event.startDate, event.endDate)} · Warehouse{' '}
              <strong className="numeric">{event.virtualWarehouseId}</strong>
            </p>
          </div>
        </div>
      </header>

      {/* Actions */}
      <div className="page__cta-row">
        {event.status === 'planning' && (
          <Link to={`/new/${event.id}`} className="btn btn--accent">
            Build allocation →
          </Link>
        )}
        {canSell && (
          <button className="btn btn--accent" onClick={() => setShowSale(true)}>
            Record sale
          </button>
        )}
        {canOpen && (
          <button
            className="btn btn--accent"
            onClick={() => {
              setEventStatus(event.id, 'live')
              setBanner('Popup opened — now live and selling.')
            }}
          >
            Open popup (go live)
          </button>
        )}
        {canReturn && !confirmReturn && (
          <button className="btn" onClick={() => setConfirmReturn(true)}>
            Draft return
          </button>
        )}
        <Link to="/transfers" className="btn btn--ghost">
          View transfers
        </Link>
      </div>

      {confirmReturn && (
        <div className="notice notice--warn">
          <strong>Return remaining stock?</strong> This creates a return transfer of{' '}
          <strong className="numeric">{units(m.onHandUnits)}</strong> units (
          {money(m.onHandCost)} at cost) from {event.name} back to{' '}
          {config.connection.mainDcName}, and moves the event to closing.
          <div className="reset-data__actions">
            <button className="btn btn--sm btn--accent" disabled={returning} onClick={doReturn}>
              {returning ? 'Creating…' : 'Confirm & create return transfer'}
            </button>
            <button className="btn btn--ghost btn--sm" onClick={() => setConfirmReturn(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="tabs">
        {(['dashboard', 'inventory', 'sales'] as Tab[]).map((t) => (
          <button
            key={t}
            className={`tabs__btn${tab === t ? ' is-active' : ''}`}
            onClick={() => setTab(t)}
          >
            {t === 'dashboard' ? 'Dashboard' : t === 'inventory' ? 'Inventory' : 'Sales log'}
            {t === 'sales' && hasSales ? ` · ${units(m.orders)}` : ''}
          </button>
        ))}
      </div>

      {tab === 'dashboard' && (
        <Dashboard
          m={m}
          progress={progress}
          hasSales={hasSales}
          onhandUnits={m.onHandUnits}
          allocatedUnits={m.allocatedUnits}
        />
      )}

      {tab === 'inventory' && (
        <>
          <section className="card panel">
            <div className="panel__head row spread">
              <div>
                <div className="eyebrow">Allocated by category</div>
                <div className="muted" style={{ fontSize: '0.85rem' }}>
                  {metric === 'value' ? 'Value at cost' : 'Units'} · {m.lineCount} styles
                </div>
              </div>
              <MetricToggle value={metric} onChange={setMetric} />
            </div>
            <StackedBar
              segments={m.byCategory.map((c) => ({
                label: c.category,
                value: metric === 'value' ? c.value : c.units,
                color: CATEGORY_COLORS[c.category] ?? '#b08d57',
              }))}
              height={14}
              showLegend
              formatValue={(v) => (metric === 'value' ? money(v) : units(v))}
            />
          </section>

          <section className="card panel">
            <div className="panel__head row spread">
              <div>
                <div className="eyebrow">
                  {adjusting ? 'Adjust inventory' : 'Inventory & sell-through'}
                </div>
                <div className="muted" style={{ fontSize: '0.85rem' }}>
                  {adjusting
                    ? 'Edit allocated units, add or remove styles — sold and on-hand recompute automatically.'
                    : `${m.lineCount} styles at ${event.name}`}
                </div>
              </div>
              <div className="row gap-2">
                {canAdjust && !adjusting && (
                  <button className="btn btn--ghost btn--sm" onClick={() => setAdjusting(true)}>
                    Adjust inventory
                  </button>
                )}
                {adjusting && hasOverride && (
                  <button
                    className="btn btn--ghost btn--sm"
                    onClick={() => clearAllocationEdit(event.id)}
                  >
                    Reset adjustments
                  </button>
                )}
                {adjusting && (
                  <button className="btn btn--accent btn--sm" onClick={() => setAdjusting(false)}>
                    Done
                  </button>
                )}
                {!adjusting && canSell && (
                  <button className="btn btn--accent btn--sm" onClick={() => setShowSale(true)}>
                    Record sale
                  </button>
                )}
              </div>
            </div>

            {adjusting ? (
              <AllocationGrid
                lines={allocationFor(event.id)}
                catalog={dcCatalog}
                eventId={event.id}
                onChange={(l) => setAllocationEdit(event.id, l)}
              />
            ) : lines.length === 0 ? (
              <EmptyState
                title="Not stocked yet"
                hint={
                  canAdjust
                    ? 'Build an allocation in New Popup, or use “Adjust inventory” to add styles manually.'
                    : 'This popup was not stocked.'
                }
              />
            ) : (
              <PopupInventoryTable lines={lines} />
            )}
          </section>

          {(m.allocatedUnits > 0 || m.onHandUnits > 0) && (
            <ShippingLabels labels={pickLabels} title="Pick list · DC → popup" />
          )}
        </>
      )}

      {tab === 'sales' && (
        <section className="card panel">
          <div className="panel__head row spread">
            <div>
              <div className="eyebrow">Sales log</div>
              <div className="muted" style={{ fontSize: '0.85rem' }}>
                {m.orders} orders · {money(m.revenue)} revenue · {m.newCustomers} new /{' '}
                {m.returningCustomers} returning · {m.emailCaptures} emails captured
              </div>
            </div>
            {canSell && (
              <button className="btn btn--accent btn--sm" onClick={() => setShowSale(true)}>
                Record sale
              </button>
            )}
          </div>
          {sales.length === 0 ? (
            <EmptyState title="No sales yet" hint="Record a sale once the popup is live." />
          ) : (
            <SalesLog sales={sales} />
          )}
        </section>
      )}

      {showSale && (
        <SaleDialog
          event={event}
          lines={lines}
          onClose={() => setShowSale(false)}
          onRecorded={(s) => {
            setBanner(`Recorded ${units(s.units)} × ${s.styleName} for ${money(s.saleValue)}.`)
            setTab('dashboard')
          }}
        />
      )}

      <div className="page__cta-row">
        <button className="btn btn--ghost" onClick={() => navigate('/new')}>
          + New popup
        </button>
      </div>
    </div>
  )
}

// ── Dashboard tab ────────────────────────────────────────────────────────────

function Dashboard({
  m,
  progress,
  hasSales,
  onhandUnits,
  allocatedUnits,
}: {
  m: EventMetrics
  progress: ReturnType<typeof runProgress>
  hasSales: boolean
  onhandUnits: number
  allocatedUnits: number
}) {
  const perDay = m.soldUnits / Math.max(1, progress.dayOfRun || progress.totalDays)
  const vsTarget =
    m.event.salesTarget && m.revenue > 0 ? m.revenue / m.event.salesTarget - 1 : null

  return (
    <>
      {/* Run progress */}
      <section className="card panel run-progress">
        <div className="run-progress__head">
          <div>
            <div className="eyebrow">Run</div>
            <div className="run-progress__label">
              {progress.started
                ? `Day ${progress.dayOfRun} of ${progress.totalDays}`
                : `Opens in ${progress.totalDays} days`}
            </div>
          </div>
          <div className="run-progress__right numeric muted">
            {progress.ended
              ? 'Run complete'
              : progress.started
                ? `${progress.daysLeft} day${progress.daysLeft === 1 ? '' : 's'} left`
                : dateLong(m.event.startDate)}
          </div>
        </div>
        <div className="run-progress__bar">
          <div
            className="run-progress__fill"
            style={{ width: `${Math.round(progress.pctElapsed * 100)}%` }}
          />
        </div>
      </section>

      {!hasSales ? (
        <EmptyState
          title={
            m.event.status === 'planning'
              ? 'Not stocked yet'
              : 'Stocked — not selling yet'
          }
          hint={
            m.event.status === 'planning'
              ? 'Build an allocation to stock the popup, then open it to start selling.'
              : `${units(onhandUnits)} of ${units(allocatedUnits)} units staged. Open the popup to start recording sales.`
          }
        />
      ) : (
        <>
          {/* Hero KPIs */}
          <section className="hero-kpis">
            <HeroKpi
              label="Total sales"
              value={money(m.revenue)}
              delta={
                vsTarget != null
                  ? { text: `${vsTarget >= 0 ? '↑' : '↓'} ${Math.abs(Math.round(vsTarget * 100))}% vs target`, good: vsTarget >= 0 }
                  : undefined
              }
              sub={vsTarget == null ? `${percent(m.marginPct)} margin` : undefined}
            />
            <HeroKpi
              label="Units sold"
              value={units(m.soldUnits)}
              sub={`${Math.round(perDay)} / day avg`}
            />
            <HeroKpi
              label="Foot traffic"
              value={units(m.footTraffic)}
              sub={m.peakHour != null ? `peak ${hourLabel(m.peakHour)}` : 'visitors'}
            />
            <HeroKpi
              label="Conversion"
              value={percent(m.conversionPct, 1)}
              sub="visitor → buyer"
            />
            <HeroKpi
              label="Net new customers"
              value={units(m.newCustomers)}
              delta={{ text: `${percent(m.newBuyerPct)} of buyers`, good: true }}
            />
            <HeroKpi
              label="Avg order value"
              value={money(m.avgOrderValue)}
              sub={`${m.itemsPerOrder.toFixed(1)} items / order`}
            />
          </section>

          {/* Sales by hour + customer mix */}
          <section className="dash-row">
            <div className="card panel">
              <div className="eyebrow">Sales by hour</div>
              <div className="muted" style={{ fontSize: '0.85rem' }}>
                When the store makes money — lunch and after-work peaks
              </div>
              <HourBars data={m.salesByHour} />
            </div>
            <div className="card panel dash-mix">
              <div className="eyebrow">Customer mix</div>
              <div className="muted" style={{ fontSize: '0.85rem' }}>
                New vs. returning · {m.emailCaptures} emails captured (
                {percent(m.emailCaptureRate)})
              </div>
              <Donut
                segments={[
                  { label: 'New', value: m.newCustomers, color: '#6b7b8c' },
                  { label: 'Returning', value: m.returningCustomers, color: '#b08d57' },
                ]}
                centerLabel={units(m.orders)}
                centerSub="orders"
              />
            </div>
          </section>

          {/* Top sellers + daily revenue */}
          <section className="dash-row">
            <div className="card panel">
              <div className="eyebrow">Top sellers</div>
              <div className="muted" style={{ fontSize: '0.85rem' }}>
                Units sold · what's flying off the floor
              </div>
              <TopSellers m={m} />
            </div>
            <div className="card panel">
              <div className="eyebrow">Daily revenue</div>
              <div className="muted" style={{ fontSize: '0.85rem' }}>
                Revenue with email captures overlaid — the rhythm of the run
              </div>
              <TrendChart
                labels={m.salesByDay.map((d) => d.day.slice(5))}
                series={[
                  {
                    label: 'Revenue',
                    color: '#8a6d3f',
                    area: true,
                    values: m.salesByDay.map((d) => d.revenue),
                  },
                  {
                    label: 'Email captures',
                    color: '#6b7b8c',
                    dashed: true,
                    values: m.salesByDay.map((d) => d.emailCaptures),
                  },
                ]}
                formatValue={(v) => moneyCompact(v)}
              />
            </div>
          </section>
        </>
      )}
    </>
  )
}

function HeroKpi({
  label,
  value,
  sub,
  delta,
}: {
  label: string
  value: string
  sub?: string
  delta?: { text: string; good: boolean }
}) {
  return (
    <div className="card hero-kpi">
      <div className="eyebrow">{label}</div>
      <div className="hero-kpi__value numeric">{value}</div>
      {delta ? (
        <div className={`hero-kpi__delta${delta.good ? ' is-good' : ' is-bad'}`}>
          {delta.text}
        </div>
      ) : (
        sub && <div className="hero-kpi__sub muted numeric">{sub}</div>
      )}
    </div>
  )
}

function hourLabel(h: number): string {
  const period = h < 12 ? 'a' : 'p'
  const hr = h % 12 === 0 ? 12 : h % 12
  return `${hr}${period}`
}

function HourBars({ data }: { data: { hour: number; units: number; revenue: number }[] }) {
  if (data.length === 0)
    return <p className="muted" style={{ fontSize: '0.85rem' }}>No sales recorded yet.</p>
  const max = Math.max(...data.map((d) => d.revenue), 1)
  return (
    <div className="hourbars">
      {data.map((d) => (
        <div
          key={d.hour}
          className="hourbar"
          title={`${hourLabel(d.hour)}: ${money(d.revenue)} · ${units(d.units)} units`}
        >
          <div className="hourbar__col">
            <div
              className="hourbar__fill"
              style={{ height: `${Math.max(4, (d.revenue / max) * 100)}%` }}
            />
          </div>
          <div className="hourbar__label muted numeric">{hourLabel(d.hour)}</div>
        </div>
      ))}
    </div>
  )
}

function TopSellers({ m }: { m: EventMetrics }) {
  const rows = [...m.topStyles]
    .filter((s) => s.soldUnits > 0)
    .sort((a, b) => b.soldUnits - a.soldUnits)
    .slice(0, 6)
  if (rows.length === 0)
    return <p className="muted" style={{ fontSize: '0.85rem' }}>No sales recorded yet.</p>
  const max = Math.max(...rows.map((r) => r.soldUnits), 1)
  return (
    <ul className="topsellers">
      {rows.map((r) => (
        <li key={r.itemNumber} className="topseller">
          <div className="topseller__row">
            <span className="topseller__name">{r.styleName}</span>
            <span className="topseller__val numeric">{units(r.soldUnits)}</span>
          </div>
          <div className="topseller__bar">
            <div
              className="topseller__fill"
              style={{
                width: `${(r.soldUnits / max) * 100}%`,
                background: CATEGORY_COLORS[r.category] ?? '#b08d57',
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}

function SalesLog({ sales }: { sales: Sale[] }) {
  const recent = [...sales].sort((a, b) => (a.ts < b.ts ? 1 : -1)).slice(0, 60)
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>When</th>
            <th>Style</th>
            <th className="th-right">Units</th>
            <th className="th-right">Unit price</th>
            <th className="th-center">Disc.</th>
            <th className="th-right">Sale value</th>
            <th>Shopper</th>
            <th className="th-center">Email</th>
          </tr>
        </thead>
        <tbody>
          {recent.map((s) => (
            <tr key={s.id}>
              <td className="muted numeric">
                {new Date(s.ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                {' · '}
                {hourLabel(Number(s.ts.slice(11, 13)) || 0)}
              </td>
              <td className="td-style">{s.styleName}</td>
              <td className="td-right numeric">{units(s.units)}</td>
              <td className="td-right numeric muted">{moneyCents(s.unitPrice)}</td>
              <td className="td-center numeric muted">{s.discountPct ? `${s.discountPct}%` : '—'}</td>
              <td className="td-right numeric">{money(s.saleValue)}</td>
              <td>
                <span className={`shopper-badge shopper-badge--${s.shopperType}`}>
                  {s.shopperType === 'new' ? 'New' : 'Returning'}
                </span>
              </td>
              <td className="td-center">
                {s.emailCaptured ? (
                  <span className="email-badge" title="Email / SMS captured">
                    ✉
                  </span>
                ) : (
                  <span className="muted">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
