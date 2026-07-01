import type {
  AllocationLine,
  AllocationTemplate,
  DcCatalogItem,
  Metric,
  PopupEvent,
  PopupInventoryLine,
  ProductCategory,
  Sale,
  Season,
} from '../models/types'
import type { ActionCard } from '../models/chat'
import type { AppConfig } from '../models/config'
import { TRANSFER_STATUS_LABEL, type TransferOrder } from '../models/operations'
import { topSellers, type EventMetrics } from './aggregations'
import { money, units, percent } from './format'

/** Snapshot of app data the tools read from (mock or live, same shape). */
export interface AgentData {
  metrics: EventMetrics[]
  dcCatalog: DcCatalogItem[]
  transfers: TransferOrder[]
  templates: AllocationTemplate[]
  inventoryFor: (eventId: string) => PopupInventoryLine[]
  salesFor: (eventId: string) => Sale[]
  /** Display name for an event's venue (host or venue type). */
  hostName: (event: PopupEvent) => string
  config: AppConfig
}

export interface ToolResult {
  model: unknown
  summary: string
  card?: ActionCard
}

export interface ToolDef {
  name: string
  description: string
  parameters: Record<string, unknown>
}

const CATEGORIES: ProductCategory[] = [
  'Knitwear',
  'Outerwear',
  'Dresses',
  'Tops',
  'Bottoms',
  'Footwear',
  'Accessories',
]
const SEASONS: Season[] = ['Spring', 'Summer', 'Fall', 'Holiday']

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

const STOP = new Set([
  'vince',
  'popup',
  'event',
  'events',
  'store',
  'the',
  'and',
  'with',
  'edit',
  'week',
  'core',
  'city',
  'faena',
  'bazaar',
  'ave',
  'contemporary',
])

// ── Resolvers ────────────────────────────────────────────────────────────────

export function resolveEvent(
  text: string | undefined,
  data: AgentData,
): PopupEvent | undefined {
  if (!text) return undefined
  const q = norm(text)
  if (!q) return undefined
  let best: PopupEvent | undefined
  let bestScore = 0
  for (const m of data.metrics) {
    const e = m.event
    const tokens = new Set<string>()
    const sources = [e.name, e.location.split('·')[0], data.hostName(e), e.id]
    for (const src of sources) {
      for (const w of src.toLowerCase().split(/[^a-z0-9]+/)) {
        if (w.length >= 3 && !STOP.has(w)) tokens.add(w)
      }
    }
    let score = 0
    for (const t of tokens) if (q.includes(t)) score++
    if (q.includes(norm(e.id))) score += 3
    if (score > bestScore) {
      bestScore = score
      best = e
    }
  }
  return bestScore > 0 ? best : undefined
}

const CATEGORY_SYNONYMS: Record<string, ProductCategory> = {
  coat: 'Outerwear',
  jacket: 'Outerwear',
  sweater: 'Knitwear',
  knit: 'Knitwear',
  cashmere: 'Knitwear',
  dress: 'Dresses',
  top: 'Tops',
  blouse: 'Tops',
  tee: 'Tops',
  shirt: 'Tops',
  pant: 'Bottoms',
  trouser: 'Bottoms',
  short: 'Bottoms',
  bottom: 'Bottoms',
  shoe: 'Footwear',
  sneaker: 'Footwear',
  sandal: 'Footwear',
  boot: 'Footwear',
  accessory: 'Accessories',
  belt: 'Accessories',
  tote: 'Accessories',
  wrap: 'Accessories',
}

export function resolveCategory(text: string | undefined): ProductCategory | undefined {
  if (!text) return undefined
  const q = norm(text)
  const direct = CATEGORIES.find((c) => q.includes(norm(c)) || norm(c).includes(q))
  if (direct && q.length >= 3) return direct
  for (const [key, cat] of Object.entries(CATEGORY_SYNONYMS)) {
    if (q.includes(key)) return cat
  }
  return undefined
}

export function resolveSeason(text: string | undefined): Season | undefined {
  if (!text) return undefined
  const q = norm(text)
  if (q.includes('winter')) return 'Holiday'
  if (q.includes('autumn')) return 'Fall'
  return SEASONS.find((s) => q.includes(norm(s)))
}

export function resolveTemplate(
  text: string | undefined,
  templates: AllocationTemplate[],
): AllocationTemplate | undefined {
  if (!text) return undefined
  const q = norm(text)
  return templates.find((t) => {
    const words = t.name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w))
    return words.some((w) => q.includes(w)) || q.includes(norm(t.name))
  })
}

function resolveStyle(
  text: string | undefined,
  lines: PopupInventoryLine[],
): PopupInventoryLine | undefined {
  if (!text) return undefined
  const q = norm(text)
  // Exact SKU first.
  const bySku = lines.find((l) => q.includes(norm(l.itemNumber)))
  if (bySku) return bySku
  let best: PopupInventoryLine | undefined
  let bestScore = 0
  for (const l of lines) {
    const words = l.styleName.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3)
    let score = 0
    for (const w of words) if (q.includes(w)) score++
    if (score > bestScore) {
      bestScore = score
      best = l
    }
  }
  return bestScore > 0 ? best : undefined
}

function metricArg(m: unknown): Metric {
  return m === 'units' ? 'units' : 'value'
}

function fmt(metric: Metric, value: number, unitCount: number): string {
  return metric === 'value' ? money(value) : `${units(unitCount)} units`
}

function latestClosed(data: AgentData): PopupEvent | undefined {
  return [...data.metrics]
    .map((m) => m.event)
    .filter((e) => e.status === 'closed')
    .sort((a, b) => (a.endDate < b.endDate ? 1 : -1))[0]
}

// ── Tool definitions ─────────────────────────────────────────────────────────

export const TOOL_DEFS: ToolDef[] = [
  {
    name: 'get_events_summary',
    description:
      'Portfolio across all popup events: allocated, sold, revenue, margin, and sell-through, with a per-event breakdown. Use for overall/portfolio questions.',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'compare_events',
    description:
      'Rank popup events by a metric (revenue, margin, margin %, sell-through, or units sold), optionally filtered to a status (live, closed, planning). Use for "which popup sold the most", comparisons, rankings.',
    parameters: {
      type: 'object',
      properties: {
        metric: {
          type: 'string',
          enum: ['revenue', 'margin', 'marginPct', 'sellThrough', 'units'],
        },
        status: {
          type: 'string',
          enum: ['live', 'stocking', 'planning', 'closing', 'closed'],
        },
      },
      required: ['metric'],
    },
  },
  {
    name: 'get_event_details',
    description:
      "One popup's KPIs: allocated, sold, revenue, margin, sell-through, remaining on-hand, top categories/styles, and pace vs target. Use when the question is about a specific popup event.",
    parameters: {
      type: 'object',
      properties: {
        event: { type: 'string', description: 'Event name, host, city, or id' },
      },
      required: ['event'],
    },
  },
  {
    name: 'query_inventory',
    description:
      'Flexible aggregation grouped by event, category, style, or day. By day reports sold units/revenue; otherwise reports remaining on-hand. Filter by event/category/season.',
    parameters: {
      type: 'object',
      properties: {
        groupBy: { type: 'string', enum: ['event', 'category', 'style', 'day'] },
        metric: { type: 'string', enum: ['value', 'units'] },
        event: { type: 'string' },
        category: { type: 'string' },
        season: { type: 'string' },
        limit: { type: 'number' },
      },
      required: ['groupBy', 'metric'],
    },
  },
  {
    name: 'draft_allocation',
    description:
      'Propose an allocation plan for a popup from a saved template or from a previous event’s top sellers. Returns a confirmable card; it does NOT reserve stock or create the transfer by itself.',
    parameters: {
      type: 'object',
      properties: {
        event: { type: 'string', description: 'Target event name/host/city/id' },
        template: { type: 'string', description: 'Allocation template name' },
        previousEvent: {
          type: 'string',
          description: 'Past event to seed from (its top sellers)',
        },
      },
      required: ['event'],
    },
  },
  {
    name: 'record_sale',
    description:
      'Record a sale out of a live popup: pick a style, units, and an optional discount %. Returns a confirmable card; confirming records the sale and lowers on-hand.',
    parameters: {
      type: 'object',
      properties: {
        event: { type: 'string', description: 'Event name/host/city/id' },
        style: { type: 'string', description: 'Style name or SKU' },
        units: { type: 'number' },
        discountPct: { type: 'number', description: 'Discount percent (default 0)' },
      },
      required: ['event', 'style'],
    },
  },
  {
    name: 'return_remaining',
    description:
      'Draft the return of a popup’s remaining stock back to the DC. Returns a confirmable card; confirming creates the return transfer order and closes the event.',
    parameters: {
      type: 'object',
      properties: {
        event: { type: 'string', description: 'Event name/host/city/id' },
      },
      required: ['event'],
    },
  },
  {
    name: 'list_transfers',
    description:
      'List outbound (DC→popup) and return (popup→DC) transfer orders and their statuses. Use for tracking questions.',
    parameters: { type: 'object', properties: {}, required: [] },
  },
]

export function toOpenAITools() {
  return TOOL_DEFS.map((t) => ({
    type: 'function' as const,
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }))
}

// ── Executor ─────────────────────────────────────────────────────────────────

export function executeTool(
  name: string,
  args: Record<string, unknown>,
  data: AgentData,
): ToolResult {
  switch (name) {
    case 'get_events_summary':
      return eventsSummary(data)
    case 'compare_events':
      return compareEvents(data, args)
    case 'get_event_details':
      return eventDetails(data, args)
    case 'query_inventory':
      return queryInventory(data, args)
    case 'draft_allocation':
      return draftAllocation(data, args)
    case 'record_sale':
      return recordSale(data, args)
    case 'return_remaining':
      return returnRemaining(data, args)
    case 'list_transfers':
      return listTransfers(data)
    default:
      return {
        model: { error: `Unknown tool: ${name}` },
        summary: `I don't have a tool called "${name}".`,
      }
  }
}

function eventsSummary(data: AgentData): ToolResult {
  let revenue = 0
  let margin = 0
  let allocated = 0
  let sold = 0
  let onHand = 0
  let live = 0
  for (const m of data.metrics) {
    revenue += m.revenue
    margin += m.marginDollars
    allocated += m.allocatedUnits
    sold += m.soldUnits
    onHand += m.onHandUnits
    if (m.event.status === 'live') live++
  }
  const marginPct = revenue > 0 ? margin / revenue : 0
  const sellThrough = allocated > 0 ? sold / allocated : 0
  const ranked = [...data.metrics].sort((a, b) => b.revenue - a.revenue)
  const leaders = ranked
    .filter((m) => m.revenue > 0)
    .slice(0, 3)
    .map((m) => `${m.event.name} (${money(m.revenue)})`)
    .join(', ')
  return {
    model: {
      eventCount: data.metrics.length,
      liveCount: live,
      revenue,
      marginDollars: margin,
      marginPct,
      allocatedUnits: allocated,
      soldUnits: sold,
      onHandUnits: onHand,
      sellThroughPct: sellThrough,
      events: ranked.map((m) => ({
        name: m.event.name,
        status: m.event.status,
        revenue: m.revenue,
        sellThroughPct: m.sellThroughPct,
      })),
    },
    summary: `Across ${data.metrics.length} popups (${live} live), Vince has sold ${units(
      sold,
    )} units for ${money(revenue)} revenue at ${percent(marginPct)} margin — ${percent(
      sellThrough,
    )} sell-through, ${units(onHand)} units still on the floor. Top by revenue: ${
      leaders || 'none yet'
    }.`,
  }
}

function eventMetricValue(m: EventMetrics, metric: string): number {
  switch (metric) {
    case 'margin':
      return m.marginDollars
    case 'marginPct':
      return m.marginPct
    case 'sellThrough':
      return m.sellThroughPct
    case 'units':
      return m.soldUnits
    default:
      return m.revenue
  }
}

function compareEvents(data: AgentData, args: Record<string, unknown>): ToolResult {
  const metric = String(args.metric ?? 'revenue')
  const status = args.status as string | undefined
  const rows = data.metrics
    .filter((m) => (status ? m.event.status === status : true))
    .map((m) => ({
      name: m.event.name,
      status: m.event.status,
      value: eventMetricValue(m, metric),
    }))
    .sort((a, b) => b.value - a.value)

  const isPct = metric === 'marginPct' || metric === 'sellThrough'
  const isMoney = metric === 'revenue' || metric === 'margin'
  const show = (v: number) =>
    isPct ? percent(v) : isMoney ? money(v) : `${units(v)} units`
  const label =
    metric === 'marginPct'
      ? 'margin %'
      : metric === 'sellThrough'
        ? 'sell-through'
        : metric === 'units'
          ? 'units sold'
          : metric
  const list = rows.map((r, i) => `${i + 1}. ${r.name} — ${show(r.value)}`).join('\n')
  return {
    model: { metric, status: status ?? 'all', ranking: rows },
    summary: rows.length
      ? `By ${label}${status ? ` (${status})` : ''}, ${rows[0].name} leads with ${show(
          rows[0].value,
        )}.\n${list}`
      : `No events match${status ? ` status "${status}"` : ''}.`,
  }
}

function eventDetails(data: AgentData, args: Record<string, unknown>): ToolResult {
  const event = resolveEvent(args.event as string, data)
  if (!event) {
    return {
      model: { error: 'event_not_found', query: args.event },
      summary: `I couldn't match a popup for "${args.event}". Events: ${data.metrics
        .map((m) => m.event.name)
        .join('; ')}.`,
    }
  }
  const m = data.metrics.find((x) => x.event.id === event.id)!
  const topCats = m.byCategory
    .slice(0, 3)
    .map((c) => `${c.category} (${units(c.units)} u)`)
    .join(', ')
  const topStyles = m.topStyles
    .filter((s) => s.soldUnits > 0)
    .slice(0, 3)
    .map((s) => `${s.styleName} (${units(s.soldUnits)} sold)`)
    .join(', ')
  const pace = m.paceVsTarget != null ? ` Pace vs target: ${percent(m.paceVsTarget)}.` : ''
  const cust =
    m.orders > 0
      ? ` ${units(m.footTraffic)} visitors → ${percent(m.conversionPct, 1)} conversion; ${units(
          m.newCustomers,
        )} new customers (${percent(m.newBuyerPct)}), ${units(m.emailCaptures)} emails captured; AOV ${money(
          m.avgOrderValue,
        )}.`
      : ''
  return {
    model: {
      event: event.name,
      status: event.status,
      allocatedUnits: m.allocatedUnits,
      soldUnits: m.soldUnits,
      onHandUnits: m.onHandUnits,
      revenue: m.revenue,
      marginDollars: m.marginDollars,
      marginPct: m.marginPct,
      sellThroughPct: m.sellThroughPct,
      orders: m.orders,
      avgOrderValue: m.avgOrderValue,
      footTraffic: m.footTraffic,
      conversionPct: m.conversionPct,
      newCustomers: m.newCustomers,
      returningCustomers: m.returningCustomers,
      emailCaptures: m.emailCaptures,
      salesTarget: event.salesTarget,
      paceVsTarget: m.paceVsTarget,
    },
    summary:
      `${event.name} — ${event.status}. Allocated ${units(m.allocatedUnits)} units; sold ${units(
        m.soldUnits,
      )} for ${money(m.revenue)} (${percent(m.marginPct)} margin), ${percent(
        m.sellThroughPct,
      )} sell-through, ${units(m.onHandUnits)} units remaining.${pace}${cust}` +
      (topCats ? ` Top categories: ${topCats}.` : '') +
      (topStyles ? ` Best sellers: ${topStyles}.` : ''),
  }
}

interface Bucket {
  label: string
  units: number
  value: number
}

function queryInventory(data: AgentData, args: Record<string, unknown>): ToolResult {
  const metric = metricArg(args.metric)
  const groupBy = (args.groupBy as string) || 'event'
  const category = resolveCategory(args.category as string)
  const season = resolveSeason(args.season as string)
  const event = resolveEvent(args.event as string, data)
  const limit = Math.min(Math.max(Number(args.limit) || 6, 1), 20)

  const buckets = new Map<string, Bucket>()
  const add = (key: string, u: number, v: number) => {
    const b = buckets.get(key) ?? { label: key, units: 0, value: 0 }
    b.units += u
    b.value += v
    buckets.set(key, b)
  }

  if (groupBy === 'day') {
    // Sales trend by day.
    for (const m of data.metrics) {
      if (event && m.event.id !== event.id) continue
      for (const d of m.salesByDay) add(d.day, d.units, d.revenue)
    }
  } else {
    // Remaining on-hand grouped by event/category/style.
    for (const m of data.metrics) {
      if (event && m.event.id !== event.id) continue
      for (const l of data.inventoryFor(m.event.id)) {
        if (category && l.category !== category) continue
        if (season && l.season !== season) continue
        const key =
          groupBy === 'event'
            ? m.event.name
            : groupBy === 'category'
              ? l.category
              : l.styleName
        add(key, l.unitsOnHand, l.unitsOnHand * l.unitCost)
      }
    }
  }

  const rows = [...buckets.values()]
    .sort((a, b) => (metric === 'value' ? b.value - a.value : b.units - a.units))
    .slice(0, limit)
  const scope = [event?.name, category, season].filter(Boolean).join(' · ')
  const noun = groupBy === 'day' ? 'sold' : 'on-hand'
  const list = rows.map((r) => `• ${r.label} — ${fmt(metric, r.value, r.units)}`).join('\n')
  return {
    model: { groupBy, metric, scope: scope || 'all popups', rows },
    summary: rows.length
      ? `${scope ? scope + ': ' : ''}top ${rows.length} by ${groupBy} (${noun}, ${
          metric === 'value' ? 'value' : 'units'
        }).\n${list}`
      : `No ${noun} data matches ${scope || 'that query'}.`,
  }
}

/** Turn template/previous-event seeds into validated allocation lines. */
function linesFromCatalog(
  eventId: string,
  seeds: Array<{ itemNumber: string; plannedUnits: number }>,
  data: AgentData,
  source: AllocationLine['source'],
): AllocationLine[] {
  const out: AllocationLine[] = []
  for (const seed of seeds) {
    const c = data.dcCatalog.find(
      (x) => norm(x.itemNumber) === norm(seed.itemNumber),
    )
    if (!c) continue
    out.push({
      id: `${eventId}-${c.itemNumber}`,
      eventId,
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

function draftAllocation(data: AgentData, args: Record<string, unknown>): ToolResult {
  const event = resolveEvent(args.event as string, data)
  if (!event) {
    return {
      model: { error: 'event_not_found', query: args.event },
      summary: `Which popup should I build an allocation for? Events: ${data.metrics
        .map((m) => m.event.name)
        .join('; ')}.`,
    }
  }

  let lines: AllocationLine[] = []
  let sourceLabel = ''
  let source: AllocationLine['source'] = 'template'

  const template = resolveTemplate(args.template as string, data.templates)
  const prevEvent =
    resolveEvent(args.previousEvent as string, data) ??
    (args.previousEvent ? latestClosed(data) : undefined)

  if (template) {
    lines = linesFromCatalog(
      event.id,
      template.lines.map((l) => ({ itemNumber: l.itemNumber, plannedUnits: l.plannedUnits })),
      data,
      'template',
    )
    sourceLabel = `template "${template.name}"`
    source = 'template'
  } else if (prevEvent) {
    const sellers = topSellers(
      data.inventoryFor(prevEvent.id),
      data.salesFor(prevEvent.id),
    )
    lines = linesFromCatalog(event.id, sellers.map((s) => ({ itemNumber: s.itemNumber, plannedUnits: s.soldUnits })), data, 'previous-event')
    sourceLabel = `${prevEvent.name}'s top sellers`
    source = 'previous-event'
  } else {
    // Default: first template.
    const t = data.templates[0]
    if (t) {
      lines = linesFromCatalog(
        event.id,
        t.lines.map((l) => ({ itemNumber: l.itemNumber, plannedUnits: l.plannedUnits })),
        data,
        'template',
      )
      sourceLabel = `template "${t.name}"`
    }
  }

  if (lines.length === 0) {
    return {
      model: { error: 'no_lines', event: event.name },
      summary: `I couldn't build allocation lines for ${event.name}. Name a template (${data.templates
        .map((t) => t.name)
        .join(', ')}) or a previous event.`,
    }
  }

  const totalUnits = lines.reduce((s, l) => s + l.plannedUnits, 0)
  const totalCost = lines.reduce((s, l) => s + l.plannedUnits * l.unitCost, 0)
  const totalRetail = lines.reduce((s, l) => s + l.plannedUnits * l.retailPrice, 0)
  const shortfallCount = lines.filter((l) => l.plannedUnits > l.dcOnHand).length

  return {
    model: {
      event: event.name,
      source,
      sourceLabel,
      lineCount: lines.length,
      totalUnits,
      totalCost,
      totalRetail,
      shortfallCount,
    },
    summary: `Drafted an allocation for ${event.name} from ${sourceLabel}: ${units(
      totalUnits,
    )} units across ${lines.length} styles (${money(totalCost)} at cost, ${money(
      totalRetail,
    )} at retail).${
      shortfallCount ? ` ${shortfallCount} line(s) exceed DC on-hand — review before confirming.` : ''
    } Confirm to reserve the stock and create the DC → popup transfer.`,
    card: {
      kind: 'allocation',
      eventId: event.id,
      eventName: event.name,
      sourceLabel,
      source,
      totalUnits,
      totalCost,
      totalRetail,
      lineCount: lines.length,
      shortfallCount,
      lines,
      status: 'proposed',
    },
  }
}

function recordSale(data: AgentData, args: Record<string, unknown>): ToolResult {
  const event = resolveEvent(args.event as string, data)
  if (!event) {
    return {
      model: { error: 'event_not_found', query: args.event },
      summary: `Which popup is the sale from? Events: ${data.metrics
        .map((m) => m.event.name)
        .join('; ')}.`,
    }
  }
  const lines = data.inventoryFor(event.id).filter((l) => l.unitsOnHand > 0)
  const line = resolveStyle(args.style as string, lines)
  if (!line) {
    return {
      model: { error: 'style_not_found', event: event.name, query: args.style },
      summary: `I couldn't find "${args.style}" on hand at ${event.name}. In stock: ${lines
        .slice(0, 6)
        .map((l) => l.styleName)
        .join(', ')}.`,
    }
  }
  const reqUnits = Math.max(1, Math.round(Number(args.units) || 1))
  const soldUnits = Math.min(reqUnits, line.unitsOnHand)
  const discountPct = Math.min(Math.max(Number(args.discountPct) || 0, 0), 80)
  const unitPrice = Math.round(line.retailPrice * (1 - discountPct / 100))
  const saleValue = unitPrice * soldUnits
  return {
    model: {
      event: event.name,
      style: line.styleName,
      itemNumber: line.itemNumber,
      units: soldUnits,
      unitPrice,
      discountPct,
      saleValue,
    },
    summary: `Ready to record ${units(soldUnits)} × ${line.styleName} at ${money(
      unitPrice,
    )}${discountPct ? ` (−${discountPct}%)` : ''} = ${money(saleValue)} from ${
      event.name
    }. Confirm to log the sale and lower on-hand.`,
    card: {
      kind: 'sale',
      eventId: event.id,
      eventName: event.name,
      itemNumber: line.itemNumber,
      styleName: line.styleName,
      units: soldUnits,
      unitPrice,
      discountPct,
      saleValue,
      status: 'proposed',
    },
  }
}

function returnRemaining(data: AgentData, args: Record<string, unknown>): ToolResult {
  const event = resolveEvent(args.event as string, data)
  if (!event) {
    return {
      model: { error: 'event_not_found', query: args.event },
      summary: `Which popup should I return leftovers from? Events: ${data.metrics
        .map((m) => m.event.name)
        .join('; ')}.`,
    }
  }
  const lines = data.inventoryFor(event.id).filter((l) => l.unitsOnHand > 0)
  if (lines.length === 0) {
    return {
      model: { error: 'nothing_to_return', event: event.name },
      summary: `${event.name} has no remaining on-hand to return.`,
    }
  }
  const totalUnits = lines.reduce((s, l) => s + l.unitsOnHand, 0)
  const totalCost = lines.reduce((s, l) => s + l.unitsOnHand * l.unitCost, 0)
  return {
    model: {
      event: event.name,
      lineCount: lines.length,
      totalUnits,
      totalCost,
    },
    summary: `Ready to return ${units(totalUnits)} units (${money(
      totalCost,
    )} at cost) across ${lines.length} styles from ${event.name} back to the DC. Confirm to create the return transfer order and close the popup.`,
    card: {
      kind: 'return',
      eventId: event.id,
      eventName: event.name,
      totalUnits,
      totalCost,
      lineCount: lines.length,
      status: 'proposed',
    },
  }
}

function listTransfers(data: AgentData): ToolResult {
  const t = data.transfers
  if (t.length === 0) {
    return {
      model: { count: 0 },
      summary:
        'No transfer orders yet. Confirm an allocation to create the outbound (DC → popup) transfer, or draft a return.',
    }
  }
  const recent = t
    .slice(0, 6)
    .map(
      (x) =>
        `• ${x.id} — ${x.eventName} · ${x.direction === 'outbound' ? 'DC → popup' : 'popup → DC'} · ${units(
          x.totalUnits,
        )} units · ${TRANSFER_STATUS_LABEL[x.status]}`,
    )
    .join('\n')
  const outbound = t.filter((x) => x.direction === 'outbound').length
  const ret = t.length - outbound
  return {
    model: {
      count: t.length,
      outbound,
      return: ret,
      transfers: t.slice(0, 10).map((x) => ({
        id: x.id,
        event: x.eventName,
        direction: x.direction,
        units: x.totalUnits,
        status: x.status,
      })),
    },
    summary: `${t.length} transfer orders (${outbound} stocking, ${ret} return).\n${recent}`,
  }
}
