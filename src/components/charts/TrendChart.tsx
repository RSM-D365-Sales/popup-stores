export interface TrendSeries {
  label: string
  color: string
  dashed?: boolean
  /** Fill a soft area under this series. */
  area?: boolean
  values: number[]
}

interface Props {
  series: TrendSeries[]
  labels: string[]
  height?: number
  formatValue?: (v: number) => string
}

/**
 * A minimal multi-series line chart drawn with inline SVG — no chart lib.
 * Used for daily revenue with an email-captures overlay. The viewBox scales to
 * the container width; height is fixed.
 */
export function TrendChart({ series, labels, height = 190, formatValue }: Props) {
  const W = 640
  const H = height
  const padY = 16
  const n = labels.length
  const max = Math.max(1, ...series.flatMap((s) => s.values))
  const plot = H - padY * 2

  const x = (i: number) => (n <= 1 ? W / 2 : (i / (n - 1)) * W)
  const y = (v: number) => padY + plot - (v / max) * plot

  const line = (vals: number[]) =>
    vals.map((v, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ')
  const areaPath = (vals: number[]) =>
    `${line(vals)} L ${x(n - 1).toFixed(1)} ${H - padY} L ${x(0).toFixed(1)} ${H - padY} Z`

  const gridVals = [0, 0.5, 1].map((f) => f * max)
  // Show at most ~8 x labels so they don't collide.
  const step = Math.max(1, Math.ceil(n / 8))

  return (
    <div className="trend">
      <div className="trend__legend">
        {series.map((s) => (
          <span key={s.label} className="trend__legend-item">
            <span
              className="trend__swatch"
              style={{ background: s.dashed ? 'transparent' : s.color, borderColor: s.color }}
            />
            {s.label}
          </span>
        ))}
      </div>
      <svg
        className="trend__svg"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="Daily trend"
      >
        {gridVals.map((gv, i) => (
          <line
            key={i}
            x1={0}
            x2={W}
            y1={y(gv)}
            y2={y(gv)}
            className="trend__grid"
          />
        ))}
        {series.map((s) =>
          s.area ? (
            <path key={`a-${s.label}`} d={areaPath(s.values)} fill={s.color} opacity={0.1} />
          ) : null,
        )}
        {series.map((s) => (
          <path
            key={`l-${s.label}`}
            d={line(s.values)}
            fill="none"
            stroke={s.color}
            strokeWidth={2}
            strokeDasharray={s.dashed ? '5 5' : undefined}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      <div className="trend__xaxis">
        {labels.map((l, i) =>
          i % step === 0 || i === n - 1 ? (
            <span key={i} className="trend__xlabel muted numeric">
              {l}
            </span>
          ) : null,
        )}
      </div>
      {formatValue && (
        <div className="trend__scale muted numeric">peak {formatValue(max)}</div>
      )}
    </div>
  )
}
