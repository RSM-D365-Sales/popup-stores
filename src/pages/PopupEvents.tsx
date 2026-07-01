import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { usePopups } from '../context/PopupInventoryContext'
import type { Metric, ProductCategory } from '../models/types'
import type { CategoryAggregate } from '../models/types'
import { MetricToggle } from '../components/ui/MetricToggle'
import { EventQueueCard } from '../components/EventQueueCard'
import { LoadingState, ErrorState, EmptyState } from '../components/ui/States'
import { money, moneyCompact, units, percent, todayIso } from '../lib/format'
import { CATEGORY_COLORS, StackedBar } from '../components/charts/StackedBar'

const AS_OF = todayIso()

type StatusFilter = 'all' | 'live' | 'upcoming' | 'closed'
const FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'live', label: 'Live' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'closed', label: 'Closed' },
]

function inFilter(status: string, filter: StatusFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'live') return status === 'live'
  if (filter === 'upcoming') return status === 'planning' || status === 'stocking'
  return status === 'closed' || status === 'closing'
}

export function PopupEventsPage() {
  const navigate = useNavigate()
  const { loading, error, metrics, portfolio, hostById, refresh } = usePopups()
  const [metric, setMetric] = useState<Metric>('value')
  const [filter, setFilter] = useState<StatusFilter>('all')

  const ranked = useMemo(() => {
    const key = metric === 'value' ? 'revenue' : 'soldUnits'
    return [...metrics]
      .filter((m) => inFilter(m.event.status, filter))
      .sort((a, b) => {
        // Upcoming (no sales) sinks below events with activity; then by metric.
        const av = a[key]
        const bv = b[key]
        if (av === bv) return a.event.startDate < b.event.startDate ? 1 : -1
        return bv - av
      })
  }, [metrics, metric, filter])

  const max = ranked.length
    ? Math.max(...ranked.map((m) => (metric === 'value' ? m.revenue : m.soldUnits)), 1)
    : 0

  const portfolioMix = useMemo(() => {
    const map = new Map<ProductCategory, CategoryAggregate>()
    for (const m of metrics) {
      for (const c of m.byCategory) {
        const e = map.get(c.category) ?? { category: c.category, units: 0, value: 0 }
        e.units += c.units
        e.value += c.value
        map.set(c.category, e)
      }
    }
    return [...map.values()]
      .sort((a, b) => b.value - a.value)
      .map((c) => ({
        label: c.category,
        value: metric === 'value' ? c.value : c.units,
        color: CATEGORY_COLORS[c.category] ?? '#b08d57',
      }))
  }, [metrics, metric])

  const topByRevenue = useMemo(
    () => [...metrics].sort((a, b) => b.revenue - a.revenue)[0],
    [metrics],
  )

  if (loading) return <LoadingState label="Loading popup events…" />
  if (error)
    return (
      <ErrorState
        message={error}
        action={
          <button className="btn btn--ghost btn--sm" onClick={refresh}>
            Retry
          </button>
        }
      />
    )

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <div className="eyebrow">Popup Portfolio · as of {AS_OF}</div>
          <h1>Popup Events</h1>
          <p className="page__lede soft">
            Every Vince popup — each a time-boxed virtual warehouse. Sized by{' '}
            {metric === 'value' ? 'revenue' : 'units sold'}.
          </p>
        </div>
        <MetricToggle value={metric} onChange={setMetric} />
      </header>

      <section className="kpis">
        <Kpi
          label="Revenue to date"
          value={money(portfolio.revenue)}
          sub={`${percent(portfolio.marginPct)} margin · ${money(
            portfolio.marginDollars,
          )}`}
        />
        <Kpi
          label="Units sold"
          value={units(portfolio.soldUnits)}
          sub={`${percent(portfolio.sellThroughPct)} sell-through`}
        />
        <Kpi
          label="Live popups"
          value={String(portfolio.liveCount)}
          sub={`${portfolio.eventCount} events total`}
        />
        <Kpi
          label="Top performer"
          value={topByRevenue ? topByRevenue.event.name.replace(/^Vince × |^Vince /, '') : '—'}
          sub={topByRevenue ? money(topByRevenue.revenue) : ''}
        />
      </section>

      <section className="card panel">
        <div className="panel__head row spread">
          <div>
            <div className="eyebrow">Portfolio composition</div>
            <div className="muted" style={{ fontSize: '0.85rem' }}>
              {metric === 'value' ? 'Allocated value' : 'Allocated units'} by category
            </div>
          </div>
          <div className="seasons">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                className={`chip-toggle${filter === f.key ? ' is-active' : ''}`}
                onClick={() => setFilter(f.key)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <StackedBar
          segments={portfolioMix}
          height={14}
          showLegend
          formatValue={(v) => (metric === 'value' ? moneyCompact(v) : units(v))}
        />
      </section>

      {ranked.length === 0 ? (
        <EmptyState title="No events for this filter" hint="Try a different status." />
      ) : (
        <section className="queue-grid">
          {ranked.map((m, i) => (
            <EventQueueCard
              key={m.event.id}
              metrics={m}
              metric={metric}
              max={max}
              rank={i + 1}
              host={hostById(m.event.hostId)}
            />
          ))}
        </section>
      )}

      <div className="page__cta-row">
        <button className="btn btn--accent" onClick={() => navigate('/new')}>
          + New popup
        </button>
      </div>
    </div>
  )
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card kpi">
      <div className="eyebrow">{label}</div>
      <div className="kpi__value numeric">{value}</div>
      {sub && <div className="kpi__sub muted numeric">{sub}</div>}
    </div>
  )
}
