import type {
  AllocationTemplate,
  DcCatalogItem,
  Host,
  PopupEvent,
  PopupInventoryLine,
  ProductCategory,
  Sale,
  Season,
} from '../models/types'

/**
 * Mock popup dataset for the Vince demo.
 *
 * Stands in for what the live D365 connector would return: a DC catalog with
 * on-hand (InventOnHand at the source DC), a set of popup events (each a
 * time-boxed InventLocation), and — for events that have already run — the
 * popup on-hand and the sales rung out of them. Everything is generated
 * deterministically so the dashboard tells the same story on every reload.
 */

export const SEASONS: Season[] = ['Spring', 'Summer', 'Fall', 'Holiday']

/** Accent palette cycled through when a new event or host is added. */
export const ACCENTS = [
  '#8a6d3f',
  '#6b7b8c',
  '#7c8470',
  '#a6452f',
  '#9a8c98',
  '#5f7a55',
  '#b08d57',
  '#3f3a36',
]

/** Department-store hosts a popup can run inside. */
export const HOSTS: Host[] = [
  {
    id: 'HOST-NORD',
    name: 'Nordstrom',
    code: 'NORD',
    location: 'Seattle, WA · flagship network',
    accent: '#6b7b8c',
    domain: 'nordstrom.com',
  },
  {
    id: 'HOST-SAKS',
    name: 'Saks Fifth Avenue',
    code: 'SAKS',
    location: 'New York, NY · 5th Ave',
    accent: '#3f3a36',
    domain: 'saksfifthavenue.com',
  },
  {
    id: 'HOST-BLOOM',
    name: "Bloomingdale's",
    code: 'BLOOM',
    location: 'New York, NY · 59th St',
    accent: '#8a7b52',
    domain: 'bloomingdales.com',
  },
  {
    id: 'HOST-NEIMAN',
    name: 'Neiman Marcus',
    code: 'NEIM',
    location: 'Dallas, TX · flagship network',
    accent: '#9a3b52',
    domain: 'neimanmarcus.com',
  },
]

// ── DC catalog ───────────────────────────────────────────────────────────────

interface CatalogSeed {
  itemNumber: string
  styleName: string
  category: ProductCategory
  season: Season
  variant: string
  unitCost: number
  retailPrice: number
  dcOnHand: number
}

const CATALOG_SEED: CatalogSeed[] = [
  // Summer / Spring — for warm-weather popups
  { itemNumber: 'VD-3142', styleName: 'Tiered Midi Dress', category: 'Dresses', season: 'Summer', variant: 'Optic White', unitCost: 84, retailPrice: 285, dcOnHand: 420 },
  { itemNumber: 'VD-3110', styleName: 'Silk Slip Dress', category: 'Dresses', season: 'Spring', variant: 'Dusty Rose', unitCost: 96, retailPrice: 325, dcOnHand: 360 },
  { itemNumber: 'VT-4021', styleName: 'Silk Charmeuse Blouse', category: 'Tops', season: 'Spring', variant: 'Pale Blue', unitCost: 62, retailPrice: 225, dcOnHand: 540 },
  { itemNumber: 'VT-4088', styleName: 'Pima Cotton Long-Sleeve Tee', category: 'Tops', season: 'Summer', variant: 'White', unitCost: 24, retailPrice: 85, dcOnHand: 980 },
  { itemNumber: 'VT-4102', styleName: 'Linen Camp Shirt', category: 'Tops', season: 'Summer', variant: 'Sand', unitCost: 38, retailPrice: 145, dcOnHand: 610 },
  { itemNumber: 'VB-5012', styleName: 'Washed Cotton Wide-Leg Pant', category: 'Bottoms', season: 'Spring', variant: 'Sea Salt', unitCost: 58, retailPrice: 195, dcOnHand: 500 },
  { itemNumber: 'VB-5090', styleName: 'Linen Pull-On Short', category: 'Bottoms', season: 'Summer', variant: 'Natural', unitCost: 34, retailPrice: 125, dcOnHand: 700 },
  { itemNumber: 'VF-6203', styleName: 'Leather Lace-Up Sneaker', category: 'Footwear', season: 'Spring', variant: 'Cream', unitCost: 78, retailPrice: 225, dcOnHand: 300 },
  { itemNumber: 'VF-6255', styleName: 'Woven Slide Sandal', category: 'Footwear', season: 'Summer', variant: 'Tan', unitCost: 46, retailPrice: 165, dcOnHand: 380 },
  { itemNumber: 'VA-7081', styleName: 'Leather Belt', category: 'Accessories', season: 'Spring', variant: 'Tan', unitCost: 28, retailPrice: 95, dcOnHand: 640 },
  { itemNumber: 'VA-7120', styleName: 'Straw Market Tote', category: 'Accessories', season: 'Summer', variant: 'Natural', unitCost: 40, retailPrice: 150, dcOnHand: 260 },
  // Fall / Holiday — for cool-weather popups
  { itemNumber: 'VK-1042', styleName: 'Cashmere V-Neck Sweater', category: 'Knitwear', season: 'Fall', variant: 'Heather Steel', unitCost: 88, retailPrice: 295, dcOnHand: 460 },
  { itemNumber: 'VK-1188', styleName: 'Wool-Cashmere Funnel Neck', category: 'Knitwear', season: 'Fall', variant: 'Camel', unitCost: 102, retailPrice: 345, dcOnHand: 340 },
  { itemNumber: 'VK-1207', styleName: 'Boiled Cashmere Cardigan', category: 'Knitwear', season: 'Holiday', variant: 'Off White', unitCost: 124, retailPrice: 425, dcOnHand: 280 },
  { itemNumber: 'VO-2301', styleName: 'Belted Wool Coat', category: 'Outerwear', season: 'Fall', variant: 'Charcoal', unitCost: 168, retailPrice: 595, dcOnHand: 190 },
  { itemNumber: 'VO-2355', styleName: 'Quilted Liner Jacket', category: 'Outerwear', season: 'Holiday', variant: 'Black', unitCost: 142, retailPrice: 495, dcOnHand: 240 },
  { itemNumber: 'VB-5077', styleName: 'Tailored Wool Trouser', category: 'Bottoms', season: 'Fall', variant: 'Black', unitCost: 66, retailPrice: 245, dcOnHand: 430 },
  { itemNumber: 'VF-6240', styleName: 'Suede Block-Heel Boot', category: 'Footwear', season: 'Fall', variant: 'Cognac', unitCost: 96, retailPrice: 350, dcOnHand: 300 },
  { itemNumber: 'VA-7050', styleName: 'Cashmere Travel Wrap', category: 'Accessories', season: 'Holiday', variant: 'Grey Flannel', unitCost: 72, retailPrice: 245, dcOnHand: 350 },
  { itemNumber: 'VD-3180', styleName: 'Velvet Slip Dress', category: 'Dresses', season: 'Holiday', variant: 'Merlot', unitCost: 108, retailPrice: 365, dcOnHand: 220 },
]

export const DC_CATALOG: DcCatalogItem[] = CATALOG_SEED.map((c) => ({ ...c }))

/** Look a catalog item up by SKU (case-insensitive). */
export function catalogItem(itemNumber: string): DcCatalogItem | undefined {
  const q = itemNumber.trim().toLowerCase()
  return DC_CATALOG.find((c) => c.itemNumber.toLowerCase() === q)
}

// ── Events ───────────────────────────────────────────────────────────────────

export const MOCK_EVENTS: PopupEvent[] = [
  {
    id: 'POP-SAKS-SUM26',
    name: 'Vince × Saks · Summer Edit',
    venueType: 'department-store',
    hostId: 'HOST-SAKS',
    location: 'New York, NY · 5th Ave, L3',
    startDate: '2026-06-18',
    endDate: '2026-07-12',
    status: 'live',
    virtualWarehouseId: 'POP-SAKSNYC',
    sourceDcWarehouseId: 'DC-MAIN',
    accent: '#3f3a36',
    salesTarget: 180000,
  },
  {
    id: 'POP-NORDSF-SUM26',
    name: 'Vince × Nordstrom SF · Summer',
    venueType: 'department-store',
    hostId: 'HOST-NORD',
    location: 'San Francisco, CA · Union Square, L2',
    startDate: '2026-07-12',
    endDate: '2026-07-26',
    status: 'stocking',
    virtualWarehouseId: 'POP-NORDSF',
    sourceDcWarehouseId: 'DC-MAIN',
    accent: '#6b7b8c',
    salesTarget: 120000,
  },
  {
    id: 'POP-MIAMI-SWIM26',
    name: 'Vince Miami Swim Week Popup',
    venueType: 'fashion-event',
    location: 'Miami, FL · Faena Bazaar',
    startDate: '2026-07-20',
    endDate: '2026-07-27',
    status: 'planning',
    virtualWarehouseId: 'POP-MIAMISW',
    sourceDcWarehouseId: 'DC-MAIN',
    accent: '#7c8470',
    salesTarget: 90000,
  },
  {
    id: 'POP-BLOOM-SPR26',
    name: "Vince × Bloomingdale's · Spring Contemporary",
    venueType: 'department-store',
    hostId: 'HOST-BLOOM',
    location: 'New York, NY · 59th St, L4',
    startDate: '2026-03-01',
    endDate: '2026-03-21',
    status: 'closed',
    virtualWarehouseId: 'POP-BLOOMNYC',
    sourceDcWarehouseId: 'DC-MAIN',
    accent: '#8a7b52',
    salesTarget: 150000,
  },
  {
    id: 'POP-ASPEN-HOL25',
    name: 'Vince Aspen Winter Popup',
    venueType: 'standalone',
    location: 'Aspen, CO · E Durant Ave',
    startDate: '2025-12-10',
    endDate: '2025-12-31',
    status: 'closed',
    virtualWarehouseId: 'POP-ASPEN',
    sourceDcWarehouseId: 'DC-MAIN',
    accent: '#a6452f',
    salesTarget: 130000,
  },
]

// ── Deterministic generation of popup inventory + sales ──────────────────────

function seededInt(seed: number, min: number, max: number): number {
  const x = Math.sin(seed) * 10000
  const frac = x - Math.floor(x)
  return Math.floor(min + frac * (max - min + 1))
}

function hashString(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h
}

/** Add whole days to an ISO date (YYYY-MM-DD) and return YYYY-MM-DD. */
function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function daysBetween(a: string, b: string): number {
  const da = new Date(`${a}T12:00:00Z`).getTime()
  const db = new Date(`${b}T12:00:00Z`).getTime()
  return Math.max(1, Math.round((db - da) / 86_400_000))
}

interface EventPlan {
  /** Season set the popup buys from. */
  seasons: Season[]
  /** How many catalog styles to stock. */
  styleCount: number
  /** Scale factor on allocated units. */
  scale: number
  /** Target sell-through (0..1) at the point the snapshot is taken. */
  sellThrough: number
  /** How many days of the run have elapsed (drives the sales day spread). */
  elapsedDays: number
  /** Share of orders that are first-time shoppers (0..1). */
  newRate: number
  /** Share of orders that leave an email / SMS at checkout (0..1). */
  captureRate: number
}

const EVENT_PLANS: Record<string, EventPlan> = {
  'POP-SAKS-SUM26': { seasons: ['Summer', 'Spring'], styleCount: 12, scale: 1.15, sellThrough: 0.52, elapsedDays: 13, newRate: 0.61, captureRate: 0.54 },
  'POP-NORDSF-SUM26': { seasons: ['Summer', 'Spring'], styleCount: 11, scale: 0.9, sellThrough: 0, elapsedDays: 0, newRate: 0.6, captureRate: 0.5 },
  'POP-BLOOM-SPR26': { seasons: ['Spring', 'Summer'], styleCount: 13, scale: 1.25, sellThrough: 0.84, elapsedDays: 20, newRate: 0.58, captureRate: 0.6 },
  'POP-ASPEN-HOL25': { seasons: ['Holiday', 'Fall'], styleCount: 12, scale: 1.0, sellThrough: 0.9, elapsedDays: 21, newRate: 0.66, captureRate: 0.57 },
  // Miami (planning) intentionally has no plan — no stock yet.
}

// Store hours weighted toward lunch (12–1) and after-work (5–6) peaks.
const PEAK_HOURS = [10, 11, 12, 12, 13, 13, 14, 15, 16, 17, 17, 18, 18, 19]

interface EventData {
  inventory: PopupInventoryLine[]
  sales: Sale[]
}

function buildEventData(event: PopupEvent, plan: EventPlan): EventData {
  const inventory: PopupInventoryLine[] = []
  const sales: Sale[] = []
  let seed = hashString(event.id) % 90000

  const pool = DC_CATALOG.filter((c) => plan.seasons.includes(c.season))
  const styles = pool.slice(0, Math.min(plan.styleCount, pool.length))
  let saleSeq = 0

  for (const style of styles) {
    const baseAlloc = seededInt(seed++, 20, 90)
    const allocated = Math.max(6, Math.round(baseAlloc * plan.scale))
    // Per-style sell-through jitter around the event target. A zero-target
    // (not-yet-open) event stays at zero — no phantom sales before it's live.
    const jitter = (seededInt(seed++, 0, 40) - 20) / 100 // -0.20..+0.20
    const st = plan.sellThrough <= 0 ? 0 : Math.min(0.98, Math.max(0, plan.sellThrough + jitter))
    const soldUnits = Math.round(allocated * st)
    const onHand = Math.max(0, allocated - soldUnits)

    inventory.push({
      id: `${event.id}-${style.itemNumber}`,
      eventId: event.id,
      itemNumber: style.itemNumber,
      styleName: style.styleName,
      category: style.category,
      season: style.season,
      variant: style.variant,
      unitCost: style.unitCost,
      retailPrice: style.retailPrice,
      unitsOnHand: onHand,
      unitsSold: soldUnits,
      unitsReturned: 0,
    })

    // Break the style's sold units into individual transactions (1–4 units per
    // basket) so the sales log, hourly peaks, AOV, and customer mix look real.
    if (soldUnits > 0 && plan.elapsedDays > 0) {
      let remaining = soldUnits
      while (remaining > 0) {
        const qty = Math.min(remaining, 1 + seededInt(seed++, 0, 3))
        remaining -= qty
        const dayOffset = seededInt(seed++, 0, plan.elapsedDays - 1)
        const hour = PEAK_HOURS[seededInt(seed++, 0, PEAK_HOURS.length - 1)]
        const minute = seededInt(seed++, 0, 59)
        const ts = `${addDaysIso(event.startDate, dayOffset)}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`
        // Mostly full price; occasional promo discount.
        const discountPct = seededInt(seed++, 0, 10) > 8 ? [10, 15, 20][seededInt(seed++, 0, 2)] : 0
        const unitPrice = Math.round(style.retailPrice * (1 - discountPct / 100))
        const saleValue = unitPrice * qty
        const cost = style.unitCost * qty
        const shopperType = seededInt(seed++, 0, 100) < plan.newRate * 100 ? 'new' : 'returning'
        // New shoppers give an email more often (that's the popup's lead-gen play).
        const captureChance = shopperType === 'new' ? plan.captureRate + 0.15 : plan.captureRate - 0.1
        const emailCaptured = seededInt(seed++, 0, 100) < captureChance * 100
        sales.push({
          id: `SALE-${event.id.slice(4, 10)}-${String(++saleSeq).padStart(4, '0')}`,
          eventId: event.id,
          ts,
          itemNumber: style.itemNumber,
          styleName: style.styleName,
          units: qty,
          unitPrice,
          discountPct,
          saleValue,
          cost,
          margin: saleValue - cost,
          shopperType,
          emailCaptured,
        })
      }
    }
  }

  sales.sort((a, b) => (a.ts < b.ts ? -1 : 1))
  return { inventory, sales }
}

const BUILT: Record<string, EventData> = {}
for (const event of MOCK_EVENTS) {
  const plan = EVENT_PLANS[event.id]
  BUILT[event.id] = plan ? buildEventData(event, plan) : { inventory: [], sales: [] }
}

export function mockPopupInventory(eventId: string): PopupInventoryLine[] {
  return (BUILT[eventId]?.inventory ?? []).map((l) => ({ ...l }))
}

export function mockSales(eventId: string): Sale[] {
  return (BUILT[eventId]?.sales ?? []).map((s) => ({ ...s }))
}

// Silence the unused-warning for the helper used by tooling/consumers.
void daysBetween

// ── Allocation templates ─────────────────────────────────────────────────────

/** Build template lines from catalog SKUs with suggested planned units. */
function tpl(entries: Array<[string, number]>): AllocationTemplate['lines'] {
  return entries.flatMap(([item, units]) => {
    const c = catalogItem(item)
    if (!c) return []
    return [
      {
        itemNumber: c.itemNumber,
        styleName: c.styleName,
        category: c.category,
        season: c.season,
        variant: c.variant,
        plannedUnits: units,
      },
    ]
  })
}

export const ALLOCATION_TEMPLATES: AllocationTemplate[] = [
  {
    id: 'TPL-SUMMER-CORE',
    name: 'Contemporary Summer Core',
    description: 'A warm-weather capsule: dresses, lightweight tops, sandals.',
    lines: tpl([
      ['VD-3142', 48],
      ['VD-3110', 36],
      ['VT-4021', 60],
      ['VT-4088', 90],
      ['VT-4102', 54],
      ['VB-5090', 60],
      ['VF-6255', 40],
      ['VA-7120', 30],
      ['VA-7081', 48],
    ]),
  },
  {
    id: 'TPL-HOLIDAY-CORE',
    name: 'Holiday Gifting Core',
    description: 'Cashmere-forward gifting assortment for a December run.',
    lines: tpl([
      ['VK-1042', 54],
      ['VK-1188', 42],
      ['VK-1207', 36],
      ['VO-2355', 30],
      ['VD-3180', 28],
      ['VA-7050', 48],
      ['VB-5077', 40],
      ['VF-6240', 30],
    ]),
  },
  {
    id: 'TPL-EVENT-EDIT',
    name: 'Fashion-Event Edit',
    description: 'A tight, high-impact edit for a short fashion-event popup.',
    lines: tpl([
      ['VD-3142', 30],
      ['VD-3110', 24],
      ['VT-4021', 36],
      ['VF-6203', 24],
      ['VA-7120', 20],
    ]),
  },
]
