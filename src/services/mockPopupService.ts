import type {
  DcCatalogItem,
  Host,
  PopupEvent,
  PopupInventoryLine,
  Sale,
  TransferOrderResult,
} from '../models/types'
import type { AppConfig } from '../models/config'
import {
  DC_CATALOG,
  HOSTS,
  MOCK_EVENTS,
  mockPopupInventory,
  mockSales,
} from '../data/mockData'
import type { PopupService, ReturnInput, StockInput } from './popupService'

/** Simulated network latency so the demo feels like real round-trips. */
const LATENCY_MS = 320

function delay<T>(value: T, ms = LATENCY_MS): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms))
}

/**
 * In-memory implementation backed by the bundled mock dataset.
 *
 * It deliberately mirrors what the live connector will do — same method
 * signatures, same shapes — so the UI cannot tell the difference. Transfer
 * order numbers are generated locally and counted within the session.
 */
export class MockPopupService implements PopupService {
  readonly live = false
  private transferSeq = 7200

  constructor(private readonly config: AppConfig) {}

  getEvents(): Promise<PopupEvent[]> {
    return delay(MOCK_EVENTS.map((e) => ({ ...e })))
  }

  getHosts(): Promise<Host[]> {
    return delay([...HOSTS, ...this.config.customHosts])
  }

  getDcInventory(): Promise<DcCatalogItem[]> {
    return delay(DC_CATALOG.map((c) => ({ ...c })))
  }

  getPopupInventory(eventId: string): Promise<PopupInventoryLine[]> {
    return delay(mockPopupInventory(eventId))
  }

  getSales(eventId: string): Promise<Sale[]> {
    return delay(mockSales(eventId))
  }

  reserveAndStock(input: StockInput): Promise<TransferOrderResult> {
    const { event, lines } = input
    const totalUnits = lines.reduce((s, l) => s + l.plannedUnits, 0)
    const totalValue = lines.reduce((s, l) => s + l.plannedUnits * l.unitCost, 0)
    const result: TransferOrderResult = {
      transferOrderNumber: `TO-${this.config.connection.dataAreaId}-${++this
        .transferSeq}`,
      direction: 'outbound',
      fromWarehouseId: event.sourceDcWarehouseId,
      toWarehouseId: event.virtualWarehouseId,
      eventId: event.id,
      lineCount: lines.length,
      totalUnits,
      totalValue,
      createdAtIso: new Date().toISOString(),
      live: false,
    }
    return delay(result, 700)
  }

  recordSale(_eventId: string, _sale: Sale): Promise<void> {
    // In live D365 this would post an inventory issue / retail sale against the
    // popup warehouse. In the mock, the sale is held in the app's ops store.
    return delay(undefined, 200)
  }

  returnRemaining(input: ReturnInput): Promise<TransferOrderResult> {
    const { event, lines } = input
    const totalUnits = lines.reduce((s, l) => s + l.unitsOnHand, 0)
    const totalValue = lines.reduce((s, l) => s + l.unitsOnHand * l.unitCost, 0)
    const result: TransferOrderResult = {
      transferOrderNumber: `TO-${this.config.connection.dataAreaId}-${++this
        .transferSeq}`,
      direction: 'return',
      fromWarehouseId: event.virtualWarehouseId,
      toWarehouseId: event.sourceDcWarehouseId,
      eventId: event.id,
      lineCount: lines.length,
      totalUnits,
      totalValue,
      createdAtIso: new Date().toISOString(),
      live: false,
    }
    return delay(result, 700)
  }
}
