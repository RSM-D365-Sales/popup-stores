import type {
  CategoryAggregate,
  PopupEvent,
  PopupInventoryLine,
  ProductCategory,
  Sale,
} from '../models/types'

/** Total units stocked into the popup for a line (on-hand + sold + returned). */
export function lineAllocated(line: PopupInventoryLine): number {
  return line.unitsOnHand + line.unitsSold + line.unitsReturned
}

export interface StyleAggregate {
  itemNumber: string
  styleName: string
  category: ProductCategory
  allocatedUnits: number
  soldUnits: number
  onHandUnits: number
  revenue: number
  marginDollars: number
}

export interface DayAggregate {
  day: string // YYYY-MM-DD
  units: number
  revenue: number
  emailCaptures: number
}

export interface HourAggregate {
  hour: number // 0–23
  units: number
  revenue: number
}

/** Stable per-event hash → a deterministic, plausible conversion rate. */
function stableHash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h
}

/** Everything the dashboards, charts, and the assistant read for one event. */
export interface EventMetrics {
  event: PopupEvent
  lineCount: number
  // Allocated (what was stocked into the popup)
  allocatedUnits: number
  allocatedCost: number
  allocatedRetail: number
  // On-hand (remaining in the popup)
  onHandUnits: number
  onHandCost: number
  onHandRetail: number
  // Sent back to the DC
  returnedUnits: number
  // Sold
  soldUnits: number
  revenue: number // Σ saleValue
  cogs: number // Σ cost
  marginDollars: number // revenue − cogs
  marginPct: number // margin / revenue (0 if no revenue)
  sellThroughPct: number // soldUnits / allocatedUnits (0 if nothing allocated)
  // Orders / basket economics
  orders: number // number of sale transactions
  avgOrderValue: number // revenue / orders
  itemsPerOrder: number // units sold / orders
  // Traffic + conversion (demo/POS-flavor; derived deterministically)
  footTraffic: number // visitors over the run
  conversionPct: number // orders / footTraffic
  // Customers + lead-gen
  newCustomers: number
  returningCustomers: number
  newBuyerPct: number // new / orders
  emailCaptures: number
  emailCaptureRate: number // captures / orders
  // Breakdowns
  byCategory: CategoryAggregate[] // allocated value/units by category
  topStyles: StyleAggregate[]
  salesByDay: DayAggregate[]
  salesByHour: HourAggregate[]
  peakHour: number | null
  /** revenue / salesTarget (0..1+), or null when the event has no target. */
  paceVsTarget: number | null
}

/** Roll one event's inventory + sales into a metrics summary. */
export function buildEventMetrics(
  event: PopupEvent,
  inventory: PopupInventoryLine[],
  sales: Sale[],
): EventMetrics {
  const categoryMap = new Map<ProductCategory, CategoryAggregate>()
  const styleMap = new Map<string, StyleAggregate>()

  let allocatedUnits = 0
  let allocatedCost = 0
  let allocatedRetail = 0
  let onHandUnits = 0
  let onHandCost = 0
  let onHandRetail = 0
  let soldUnits = 0
  let returnedUnits = 0

  for (const l of inventory) {
    const allocated = lineAllocated(l)
    allocatedUnits += allocated
    allocatedCost += allocated * l.unitCost
    allocatedRetail += allocated * l.retailPrice
    onHandUnits += l.unitsOnHand
    onHandCost += l.unitsOnHand * l.unitCost
    onHandRetail += l.unitsOnHand * l.retailPrice
    soldUnits += l.unitsSold
    returnedUnits += l.unitsReturned

    const cat = categoryMap.get(l.category) ?? {
      category: l.category,
      units: 0,
      value: 0,
    }
    cat.units += allocated
    cat.value += allocated * l.unitCost
    categoryMap.set(l.category, cat)

    const style = styleMap.get(l.itemNumber) ?? {
      itemNumber: l.itemNumber,
      styleName: l.styleName,
      category: l.category,
      allocatedUnits: 0,
      soldUnits: 0,
      onHandUnits: 0,
      revenue: 0,
      marginDollars: 0,
    }
    style.allocatedUnits += allocated
    style.soldUnits += l.unitsSold
    style.onHandUnits += l.unitsOnHand
    styleMap.set(l.itemNumber, style)
  }

  const dayMap = new Map<string, DayAggregate>()
  const hourMap = new Map<number, HourAggregate>()
  let revenue = 0
  let cogs = 0
  let salesUnits = 0
  let newCustomers = 0
  let emailCaptures = 0
  for (const s of sales) {
    revenue += s.saleValue
    cogs += s.cost
    salesUnits += s.units
    if (s.shopperType === 'new') newCustomers++
    if (s.emailCaptured) emailCaptures++

    const day = s.ts.slice(0, 10)
    const d = dayMap.get(day) ?? { day, units: 0, revenue: 0, emailCaptures: 0 }
    d.units += s.units
    d.revenue += s.saleValue
    if (s.emailCaptured) d.emailCaptures++
    dayMap.set(day, d)

    const hour = Number(s.ts.slice(11, 13)) || 0
    const h = hourMap.get(hour) ?? { hour, units: 0, revenue: 0 }
    h.units += s.units
    h.revenue += s.saleValue
    hourMap.set(hour, h)

    // Fold sale economics into the style rollup even if the style isn't in the
    // on-hand snapshot anymore (fully sold through).
    const style = styleMap.get(s.itemNumber) ?? {
      itemNumber: s.itemNumber,
      styleName: s.styleName,
      category: 'Accessories' as ProductCategory,
      allocatedUnits: 0,
      soldUnits: 0,
      onHandUnits: 0,
      revenue: 0,
      marginDollars: 0,
    }
    style.revenue += s.saleValue
    style.marginDollars += s.margin
    styleMap.set(s.itemNumber, style)
  }

  const marginDollars = revenue - cogs
  const orders = sales.length
  // Deterministic per-event conversion (0.18–0.24) → visitors from orders.
  const conversion = 0.18 + (stableHash(event.id) % 7) / 100
  const footTraffic = orders > 0 ? Math.round(orders / conversion) : 0
  const returningCustomers = orders - newCustomers
  const salesByHour = [...hourMap.values()].sort((a, b) => a.hour - b.hour)
  const peakHour = salesByHour.length
    ? salesByHour.reduce((best, h) => (h.revenue > best.revenue ? h : best)).hour
    : null

  return {
    event,
    lineCount: inventory.length,
    allocatedUnits,
    allocatedCost,
    allocatedRetail,
    onHandUnits,
    onHandCost,
    onHandRetail,
    returnedUnits,
    soldUnits,
    revenue,
    cogs,
    marginDollars,
    marginPct: revenue > 0 ? marginDollars / revenue : 0,
    sellThroughPct: allocatedUnits > 0 ? soldUnits / allocatedUnits : 0,
    orders,
    avgOrderValue: orders > 0 ? revenue / orders : 0,
    itemsPerOrder: orders > 0 ? salesUnits / orders : 0,
    footTraffic,
    conversionPct: footTraffic > 0 ? orders / footTraffic : 0,
    newCustomers,
    returningCustomers,
    newBuyerPct: orders > 0 ? newCustomers / orders : 0,
    emailCaptures,
    emailCaptureRate: orders > 0 ? emailCaptures / orders : 0,
    byCategory: [...categoryMap.values()].sort((a, b) => b.value - a.value),
    topStyles: [...styleMap.values()].sort((a, b) => b.revenue - a.revenue),
    salesByDay: [...dayMap.values()].sort((a, b) => (a.day < b.day ? -1 : 1)),
    salesByHour,
    peakHour,
    paceVsTarget: event.salesTarget ? revenue / event.salesTarget : null,
  }
}

export interface PortfolioTotals {
  eventCount: number
  liveCount: number
  allocatedUnits: number
  allocatedCost: number
  onHandUnits: number
  soldUnits: number
  revenue: number
  marginDollars: number
  marginPct: number
  sellThroughPct: number
}

export function portfolioTotals(all: EventMetrics[]): PortfolioTotals {
  let allocatedUnits = 0
  let allocatedCost = 0
  let onHandUnits = 0
  let soldUnits = 0
  let revenue = 0
  let marginDollars = 0
  let liveCount = 0
  for (const m of all) {
    allocatedUnits += m.allocatedUnits
    allocatedCost += m.allocatedCost
    onHandUnits += m.onHandUnits
    soldUnits += m.soldUnits
    revenue += m.revenue
    marginDollars += m.marginDollars
    if (m.event.status === 'live') liveCount++
  }
  return {
    eventCount: all.length,
    liveCount,
    allocatedUnits,
    allocatedCost,
    onHandUnits,
    soldUnits,
    revenue,
    marginDollars,
    marginPct: revenue > 0 ? marginDollars / revenue : 0,
    sellThroughPct: allocatedUnits > 0 ? soldUnits / allocatedUnits : 0,
  }
}

/**
 * Top-selling styles from a past event — used to seed a new allocation from a
 * previous popup's actuals. A simple ranked copy by units sold, NOT a forecast.
 */
export function topSellers(
  inventory: PopupInventoryLine[],
  sales: Sale[],
  limit = 12,
): Array<{ itemNumber: string; soldUnits: number; sellThroughPct: number }> {
  const map = new Map<string, { sold: number; allocated: number }>()
  for (const l of inventory) {
    const e = map.get(l.itemNumber) ?? { sold: 0, allocated: 0 }
    e.sold += l.unitsSold
    e.allocated += lineAllocated(l)
    map.set(l.itemNumber, e)
  }
  for (const s of sales) {
    if (map.has(s.itemNumber)) continue
    const e = map.get(s.itemNumber) ?? { sold: 0, allocated: 0 }
    e.sold += s.units
    e.allocated += s.units
    map.set(s.itemNumber, e)
  }
  return [...map.entries()]
    .map(([itemNumber, v]) => ({
      itemNumber,
      soldUnits: v.sold,
      sellThroughPct: v.allocated > 0 ? v.sold / v.allocated : 0,
    }))
    .filter((r) => r.soldUnits > 0)
    .sort((a, b) => b.soldUnits - a.soldUnits)
    .slice(0, limit)
}
