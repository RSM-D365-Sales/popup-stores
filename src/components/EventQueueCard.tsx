import { useNavigate } from 'react-router-dom'
import type { Host, Metric } from '../models/types'
import { POPUP_STATUS_LABEL } from '../models/types'
import type { EventMetrics } from '../lib/aggregations'
import { money, moneyCompact, units, unitsCompact, percent, dateRange } from '../lib/format'
import { CATEGORY_COLORS, StackedBar } from './charts/StackedBar'
import { BrandLogo, type Brand } from './BrandLogo'

interface Props {
  metrics: EventMetrics
  metric: Metric
  /** Largest primary value across the queue — drives the comparison bar. */
  max: number
  rank: number
  host?: Host
}

/** Turn an event + optional host into a logo-able brand chip. */
function eventBrand(name: string, accent: string, location: string, host?: Host): Brand {
  if (host) return host
  const code =
    location
      .replace(/[^A-Za-z ]/g, ' ')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || 'POP'
  return { name, code, accent }
}

/**
 * One card in the landing "events queue". Each card represents a popup's
 * time-boxed virtual warehouse, sized by the active metric so the whole queue
 * reads as a ranked board of events.
 */
export function EventQueueCard({ metrics: m, metric, max, rank, host }: Props) {
  const navigate = useNavigate()
  const e = m.event
  const brand = eventBrand(e.name, e.accent, e.location, host)

  const primary = metric === 'value' ? m.revenue : m.soldUnits
  const primaryLabel =
    metric === 'value' ? money(m.revenue) : `${units(m.soldUnits)} sold`
  const secondaryLabel =
    metric === 'value' ? `${units(m.soldUnits)} sold` : money(m.revenue)
  const fill = max > 0 ? Math.max(6, (primary / max) * 100) : 0

  const segments = m.byCategory.map((c) => ({
    label: c.category,
    value: metric === 'value' ? c.value : c.units,
    color: CATEGORY_COLORS[c.category] ?? '#b08d57',
  }))

  const upcoming = e.status === 'planning' || e.status === 'stocking'

  return (
    <article
      className="queue-card"
      onClick={() => navigate(`/event/${e.id}`)}
      role="button"
      tabIndex={0}
      onKeyDown={(ev) => {
        if (ev.key === 'Enter') navigate(`/event/${e.id}`)
      }}
    >
      <div className="queue-card__head">
        <div className="row gap-3">
          <BrandLogo brand={brand} size={52} rounded={6} />
          <div>
            <h3 className="queue-card__name">{e.name}</h3>
            <div className="queue-card__loc muted">{e.location}</div>
          </div>
        </div>
        <div className="queue-card__rank eyebrow">#{rank}</div>
      </div>

      <div className="row spread" style={{ alignItems: 'center' }}>
        <span className={`status-pill status-pill--${e.status}`}>
          {POPUP_STATUS_LABEL[e.status]}
        </span>
        <span className="muted numeric" style={{ fontSize: '0.76rem' }}>
          {dateRange(e.startDate, e.endDate)}
        </span>
      </div>

      <div className="queue-card__metric">
        {upcoming && m.revenue === 0 ? (
          <>
            <div className="queue-card__primary numeric">
              {e.salesTarget ? money(e.salesTarget) : '—'}
            </div>
            <div className="queue-card__secondary muted numeric">
              {e.salesTarget ? 'sales target' : 'no target set'} ·{' '}
              {units(m.onHandUnits)} units staged
            </div>
          </>
        ) : (
          <>
            <div className="queue-card__primary numeric">{primaryLabel}</div>
            <div className="queue-card__secondary muted numeric">
              {secondaryLabel} · {percent(m.sellThroughPct)} sell-through ·{' '}
              {percent(m.marginPct)} margin
            </div>
          </>
        )}
      </div>

      <div className="queue-card__bar">
        <div
          className="queue-card__bar-fill"
          style={{ width: `${fill}%`, background: e.accent }}
        />
      </div>

      <div className="queue-card__breakdown">
        <StackedBar
          segments={segments}
          height={8}
          formatValue={(v) => (metric === 'value' ? moneyCompact(v) : unitsCompact(v))}
        />
        <div className="queue-card__cats">
          {m.byCategory.slice(0, 3).map((c) => (
            <span key={c.category} className="queue-card__cat muted">
              <span
                className="queue-card__cat-dot"
                style={{ background: CATEGORY_COLORS[c.category] }}
              />
              {c.category}
            </span>
          ))}
        </div>
      </div>

      <div className="queue-card__foot">
        <button
          className="btn btn--ghost btn--sm"
          onClick={(ev) => {
            ev.stopPropagation()
            navigate(e.status === 'planning' ? `/new/${e.id}` : `/event/${e.id}`)
          }}
        >
          {e.status === 'planning'
            ? 'Build allocation →'
            : e.status === 'live'
              ? 'Record sale →'
              : 'View event →'}
        </button>
      </div>
    </article>
  )
}
