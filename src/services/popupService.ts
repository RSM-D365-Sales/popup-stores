import type {
  AllocationLine,
  DcCatalogItem,
  Host,
  PopupEvent,
  PopupInventoryLine,
  Sale,
  TransferOrderResult,
} from '../models/types'

/** Confirm allocation → reserve at the DC + create the outbound transfer. */
export interface StockInput {
  event: PopupEvent
  lines: AllocationLine[]
}

/** Return remaining → create the return transfer popup → DC. */
export interface ReturnInput {
  event: PopupEvent
  lines: PopupInventoryLine[]
}

/**
 * The single seam between this app and D365 Finance & Supply Chain.
 *
 * Every screen talks to this interface and never to a concrete data source, so
 * flipping from mock to live (or swapping the live transport later) never
 * touches the UI. The mock and live implementations both satisfy it.
 */
export interface PopupService {
  readonly live: boolean
  /** Popup events (each a time-boxed virtual warehouse). */
  getEvents(): Promise<PopupEvent[]>
  /** Department-store hosts a popup can run inside. */
  getHosts(): Promise<Host[]>
  /** What's available to allocate from the source DC, with on-hand. */
  getDcInventory(): Promise<DcCatalogItem[]>
  /** On-hand + sold at a popup (populated once it's stocked). */
  getPopupInventory(eventId: string): Promise<PopupInventoryLine[]>
  /** Sales rung out of a popup. */
  getSales(eventId: string): Promise<Sale[]>

  /** Reserve the planned units at the DC and create the outbound transfer. */
  reserveAndStock(input: StockInput): Promise<TransferOrderResult>

  /** Post a sale against the popup warehouse (lowers on-hand in D365). */
  recordSale(eventId: string, sale: Sale): Promise<void>

  /** Create the return transfer order popup → DC for the remaining stock. */
  returnRemaining(input: ReturnInput): Promise<TransferOrderResult>
}
