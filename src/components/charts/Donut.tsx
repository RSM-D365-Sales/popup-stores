export interface DonutSegment {
  label: string
  value: number
  color: string
}

interface Props {
  segments: DonutSegment[]
  size?: number
  thickness?: number
  /** Big number in the hole. */
  centerLabel?: string
  /** Small caption under the center label. */
  centerSub?: string
}

/**
 * A compact donut built from a CSS conic-gradient — no chart lib. Used for the
 * new-vs-returning customer mix.
 */
export function Donut({
  segments,
  size = 148,
  thickness = 22,
  centerLabel,
  centerSub,
}: Props) {
  const total = segments.reduce((s, x) => s + x.value, 0) || 1
  let acc = 0
  const stops = segments
    .filter((s) => s.value > 0)
    .map((s) => {
      const start = (acc / total) * 360
      acc += s.value
      const end = (acc / total) * 360
      return `${s.color} ${start}deg ${end}deg`
    })
    .join(', ')
  const hole = size - thickness * 2

  return (
    <div className="donut-wrap">
      <div
        className="donut"
        style={{ width: size, height: size, background: `conic-gradient(${stops || 'var(--line) 0deg 360deg'})` }}
      >
        <div className="donut__hole" style={{ width: hole, height: hole }}>
          {centerLabel && <div className="donut__label numeric">{centerLabel}</div>}
          {centerSub && <div className="donut__sub muted">{centerSub}</div>}
        </div>
      </div>
      <ul className="donut__legend">
        {segments.map((s) => (
          <li key={s.label} className="donut__legend-item">
            <span className="donut__swatch" style={{ background: s.color }} />
            <span>{s.label}</span>
            <span className="numeric muted">
              {Math.round((s.value / total) * 100)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
