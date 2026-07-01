/** Formatting helpers shared across the UI. */

const USD = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})

const USD_CENTS = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const NUM = new Intl.NumberFormat('en-US')

/** $1,234,567 — whole dollars, for headline figures. */
export function money(value: number): string {
  return USD.format(value)
}

/** $295.00 — used for unit prices. */
export function moneyCents(value: number): string {
  return USD_CENTS.format(value)
}

/** Compact form for tight chips: $1.2M, $84K. */
export function moneyCompact(value: number): string {
  if (Math.abs(value) >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(1)}M`
  }
  if (Math.abs(value) >= 1_000) {
    return `$${Math.round(value / 1_000)}K`
  }
  return `$${Math.round(value)}`
}

/** 12,480 — thousands separators. */
export function units(value: number): string {
  return NUM.format(value)
}

/** 12.4K compact unit count. */
export function unitsCompact(value: number): string {
  if (Math.abs(value) >= 1_000) {
    return `${(value / 1_000).toFixed(1)}K`
  }
  return String(value)
}

/** 84% — a 0..1 ratio rendered as a whole-number percent. */
export function percent(ratio: number, digits = 0): string {
  if (!Number.isFinite(ratio)) return '—'
  return `${(ratio * 100).toFixed(digits)}%`
}

/** "Jun 18 – Jul 8" — a compact date range for event chips. */
export function dateRange(startIso: string, endIso: string): string {
  const s = new Date(startIso)
  const e = new Date(endIso)
  const sameYear = s.getFullYear() === e.getFullYear()
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }
  const left = s.toLocaleDateString('en-US', opts)
  const right = e.toLocaleDateString('en-US', {
    ...opts,
    year: sameYear ? undefined : 'numeric',
  })
  return `${left} – ${right}`
}

export interface RunProgress {
  totalDays: number
  /** 1-based day of the run; 0 before it starts. */
  dayOfRun: number
  daysLeft: number
  /** 0..1 fraction of the run elapsed. */
  pctElapsed: number
  started: boolean
  ended: boolean
}

/** Day-X-of-Y progress for a time-boxed popup run. */
export function runProgress(startIso: string, endIso: string, asOfIso: string): RunProgress {
  const DAY = 86_400_000
  const start = new Date(`${startIso}T12:00:00Z`).getTime()
  const end = new Date(`${endIso}T12:00:00Z`).getTime()
  const now = new Date(`${asOfIso}T12:00:00Z`).getTime()
  const totalDays = Math.max(1, Math.round((end - start) / DAY) + 1)
  const started = now >= start
  const ended = now > end
  const elapsed = Math.round((now - start) / DAY) + 1
  const dayOfRun = !started ? 0 : Math.min(totalDays, Math.max(1, elapsed))
  const daysLeft = Math.max(0, totalDays - dayOfRun)
  return {
    totalDays,
    dayOfRun,
    daysLeft,
    pctElapsed: Math.min(1, Math.max(0, dayOfRun / totalDays)),
    started,
    ended,
  }
}

/** Today's date as an ISO YYYY-MM-DD string in local time. */
export function todayIso(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** "Jun 30, 2026" */
export function dateLong(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}
