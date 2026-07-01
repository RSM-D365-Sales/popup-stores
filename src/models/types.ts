/**
 * Domain model for the Vince Popup Store Agent.
 *
 * Terminology bridge to D365 Finance & Supply Chain:
 *  - Each popup event is modeled in D365 as a dedicated, *time-boxed* warehouse
 *    (InventLocation) — the popup's virtual stockroom for the run of the event.
 *  - "Allocation" reserves stock at the source Distribution Center and creates a
 *    *Transfer Order* moving it DC → popup (an OUTBOUND transfer).
 *  - Selling decrements the popup's on-hand. At teardown, the leftover stock is
 *    moved back with a second *Transfer Order* popup → DC (a RETURN transfer).
 *
 * This mirrors the Consignment Inventory Agent's core metaphor — a partner is a
 * virtual warehouse and the agent drafts a transfer order — with the arrow
 * reversed (stock flows OUT to the popup first) and a clock added (the event has
 * a start/end date and a lifecycle).
 */

/** Product season — reused from the Consignment app's conventions. */
export type Season = 'Spring' | 'Summer' | 'Fall' | 'Holiday'

export type ProductCategory =
  | 'Knitwear'
  | 'Outerwear'
  | 'Dresses'
  | 'Tops'
  | 'Bottoms'
  | 'Footwear'
  | 'Accessories'

/** The two metrics the boards can be filtered/sorted by. */
export type Metric = 'value' | 'units'

/** Where a popup physically lives. */
export type VenueType = 'department-store' | 'fashion-event' | 'standalone'

/** Lifecycle state of a popup event. */
export type PopupStatus =
  | 'planning' // being built, no stock moved
  | 'stocking' // outbound transfer created, in transit
  | 'live' // open and selling
  | 'closing' // return being drafted
  | 'closed' // reconciled, remaining returned

export const POPUP_STATUS_LABEL: Record<PopupStatus, string> = {
  planning: 'Planning',
  stocking: 'Stocking',
  live: 'Live',
  closing: 'Closing',
  closed: 'Closed',
}

/**
 * A department-store host / venue that a popup runs inside (Nordstrom, Saks,
 * …). Repurposes the Consignment app's partner record shape so the runtime
 * logo fetch (Clearbit → favicon → monogram) is reused as-is. Optional on the
 * event: fashion-event and standalone popups have no host.
 */
export interface Host {
  id: string
  /** Display name, e.g. "Nordstrom". */
  name: string
  /** Short code used in the UI and as a D365 account hint. */
  code: string
  /** City / region label shown in the UI. */
  location: string
  /** Brand accent used for this host's visual chip (hex). */
  accent: string
  /** Primary web domain (e.g. "nordstrom.com") used to resolve the logo. */
  domain?: string
  /** Explicit logo image URL. Takes precedence over the domain lookup. */
  logoUrl?: string
}

/** A time-boxed popup store — the temporary virtual warehouse. */
export interface PopupEvent {
  id: string // e.g. "POP-NORDNYC-H26"
  name: string // "Vince × Nordstrom NYC · Holiday"
  venueType: VenueType
  hostId?: string // department-store host (reuse Host), if any
  location: string // "New York, NY · 5th Ave, L2"
  startDate: string // ISO
  endDate: string // ISO
  status: PopupStatus
  virtualWarehouseId: string // the popup's D365 InventLocationId
  sourceDcWarehouseId: string // the DC stock is reserved/transferred from
  accent: string // visual accent (reuse ACCENTS)
  salesTarget?: number // $ target for the run (optional)
}

/** Where an allocation line came from — tagged on every row for provenance. */
export type AllocationSource = 'template' | 'excel' | 'previous-event' | 'manual'

/** A planned allocation line (before it becomes on-hand at the popup). */
export interface AllocationLine {
  id: string
  eventId: string
  itemNumber: string // style / SKU
  styleName: string
  category: ProductCategory
  season: Season
  variant?: string // size / color, optional
  unitCost: number
  retailPrice: number
  plannedUnits: number
  dcOnHand: number // available at source DC (for validation)
  source: AllocationSource
}

/**
 * An item in the DC catalog — what's available to allocate from the source
 * Distribution Center, with the on-hand used to validate allocations.
 */
export interface DcCatalogItem {
  itemNumber: string
  styleName: string
  category: ProductCategory
  season: Season
  variant?: string
  unitCost: number
  retailPrice: number
  dcOnHand: number
}

/** On-hand at the popup after the outbound transfer is received. */
export interface PopupInventoryLine {
  id: string
  eventId: string
  itemNumber: string
  styleName: string
  category: ProductCategory
  season: Season
  variant?: string
  unitCost: number
  retailPrice: number
  unitsOnHand: number // decremented by sales and returns
  unitsSold: number
  unitsReturned: number // units sent back to the DC via a return transfer
}

/** Whether a sale went to a first-time or a returning shopper. */
export type ShopperType = 'new' | 'returning'

/** A single sale (one basket/transaction) rung out of the popup. */
export interface Sale {
  id: string
  eventId: string
  ts: string // ISO timestamp
  itemNumber: string
  styleName: string
  units: number
  unitPrice: number // actual sale price (may include discount)
  discountPct: number // 0 = full price
  saleValue: number // units * unitPrice
  cost: number // units * unitCost
  margin: number // saleValue - cost
  /** First-time vs returning shopper — drives the customer-mix metrics. */
  shopperType: ShopperType
  /** Did the shopper leave an email / SMS at checkout? (lead-gen metric) */
  emailCaptured: boolean
}

/** A saved allocation template — a reusable "starter" plan. */
export interface AllocationTemplate {
  id: string
  name: string // "Contemporary Holiday Core"
  description?: string
  lines: Array<
    Pick<
      AllocationLine,
      'itemNumber' | 'styleName' | 'category' | 'season' | 'variant' | 'plannedUnits'
    >
  >
}

/** Result of submitting a stocking or return transfer to D365. */
export interface TransferOrderResult {
  transferOrderNumber: string
  direction: 'outbound' | 'return'
  fromWarehouseId: string
  toWarehouseId: string
  eventId: string
  lineCount: number
  totalUnits: number
  totalValue: number
  createdAtIso: string
  /** True when produced by the live D365 connector vs. the mock. */
  live: boolean
}

/** A category rollup for mini-visuals. */
export interface CategoryAggregate {
  category: ProductCategory
  units: number
  value: number
}
