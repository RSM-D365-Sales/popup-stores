import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type {
  AllocationLine,
  PopupEvent,
  PopupInventoryLine,
  PopupStatus,
  Sale,
  ShopperType,
} from '../models/types'
import {
  TRANSFER_FLOW,
  type TransferOrder,
} from '../models/operations'
import { cartonCount } from '../lib/shipping'
import { useConfig } from './ConfigContext'

const STORAGE_KEY = 'vince-popup-agent.ops.v1'

interface PersistedOps {
  /** Events created at runtime via New Popup (base events live in mock data). */
  customEvents: PopupEvent[]
  /** Transfer orders (outbound + return) created during the session. */
  transfers: TransferOrder[]
  /** Inventory added to an event by a confirmed allocation. */
  stockedLines: Record<string, PopupInventoryLine[]>
  /** Sales recorded during the session (overlaid on base on-hand). */
  sales: Sale[]
  /** Status changes applied at runtime (base + custom events). */
  statusOverrides: Record<string, PopupStatus>
  /**
   * Manual allocation adjustments per event (planned units per style). When
   * present, it overrides the derived allocation for that popup; sold/on-hand
   * are recomputed against it. Set from the Inventory tab's Adjust mode.
   */
  allocationEdits: Record<string, AllocationLine[]>
  /**
   * Units returned to the DC per event per style, accumulated across return
   * transfers. Overlaid to draw down popup on-hand.
   */
  returns: Record<string, Record<string, number>>
}

const EMPTY: PersistedOps = {
  customEvents: [],
  transfers: [],
  stockedLines: {},
  sales: [],
  statusOverrides: {},
  allocationEdits: {},
  returns: {},
}

/** One line's worth of a return: the popup line and how many units go back. */
export interface ReturnRemoval {
  line: PopupInventoryLine
  units: number
}

interface RecordSaleInput {
  event: PopupEvent
  itemNumber: string
  styleName: string
  units: number
  unitPrice: number
  discountPct: number
  unitCost: number
  shopperType?: ShopperType
  emailCaptured?: boolean
}

interface TransfersContextValue {
  customEvents: PopupEvent[]
  transfers: TransferOrder[]
  stockedLines: Record<string, PopupInventoryLine[]>
  sales: Sale[]
  statusOverrides: Record<string, PopupStatus>
  allocationEdits: Record<string, AllocationLine[]>
  returns: Record<string, Record<string, number>>
  /** Register a runtime-created event (status: planning). */
  addEvent: (event: PopupEvent) => void
  /** Reserve at the DC + create the outbound transfer; stock the popup. */
  reserveAndStock: (
    event: PopupEvent,
    lines: AllocationLine[],
  ) => Promise<TransferOrder>
  /** Record a single sale out of a popup. */
  recordSale: (input: RecordSaleInput) => Sale
  /** Create a return transfer popup → DC for the given per-line quantities. */
  returnRemaining: (
    event: PopupEvent,
    removals: ReturnRemoval[],
    opts?: { full?: boolean },
  ) => Promise<TransferOrder>
  /** Advance a transfer one step along the lifecycle. */
  advanceStatus: (id: string) => void
  /** Jump a transfer straight to received (simulated pick + receipt). */
  receiveTransfer: (id: string) => void
  /** Force an event's lifecycle status (e.g. "open the popup"). */
  setEventStatus: (eventId: string, status: PopupStatus) => void
  /** Set the manual allocation adjustment for an event. */
  setAllocationEdit: (eventId: string, lines: AllocationLine[]) => void
  /** Drop the manual adjustment, reverting to the derived allocation. */
  clearAllocationEdit: (eventId: string) => void
  clearAll: () => void
}

const TransfersContext = createContext<TransfersContextValue | null>(null)

function load(): PersistedOps {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return EMPTY
    const parsed = JSON.parse(raw) as Partial<PersistedOps>
    return { ...EMPTY, ...parsed }
  } catch {
    return EMPTY
  }
}

/** Apply the receipt of a transfer to the owning event's status. */
function statusAfterReceipt(
  order: TransferOrder,
  overrides: Record<string, PopupStatus>,
): Record<string, PopupStatus> {
  if (order.direction === 'outbound')
    return { ...overrides, [order.eventId]: 'live' }
  // A return only closes the popup when it clears the last of the stock.
  if (order.closesEvent) return { ...overrides, [order.eventId]: 'closed' }
  return overrides
}

export function TransfersProvider({ children }: { children: ReactNode }) {
  const { service } = useConfig()
  const [state, setState] = useState<PersistedOps>(load)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      /* ignore quota / private-mode failures */
    }
  }, [state])

  const addEvent = useCallback((event: PopupEvent) => {
    setState((s) => ({
      ...s,
      customEvents: [
        { ...event, status: 'planning' },
        ...s.customEvents.filter((e) => e.id !== event.id),
      ],
    }))
  }, [])

  const reserveAndStock = useCallback(
    async (event: PopupEvent, lines: AllocationLine[]): Promise<TransferOrder> => {
      const result = await service.reserveAndStock({ event, lines })
      const stocked: PopupInventoryLine[] = lines
        .filter((l) => l.plannedUnits > 0)
        .map((l) => ({
          id: `${event.id}-${l.itemNumber}`,
          eventId: event.id,
          itemNumber: l.itemNumber,
          styleName: l.styleName,
          category: l.category,
          season: l.season,
          variant: l.variant,
          unitCost: l.unitCost,
          retailPrice: l.retailPrice,
          unitsOnHand: l.plannedUnits,
          unitsSold: 0,
          unitsReturned: 0,
        }))
      const order: TransferOrder = {
        id: result.transferOrderNumber,
        direction: 'outbound',
        eventId: event.id,
        eventName: event.name,
        fromWarehouseId: result.fromWarehouseId,
        toWarehouseId: result.toWarehouseId,
        lineCount: result.lineCount,
        totalUnits: result.totalUnits,
        totalValue: result.totalValue,
        cartons: cartonCount(result.totalUnits),
        status: 'created',
        createdAtIso: result.createdAtIso,
        live: result.live,
      }
      setState((s) => {
        let id = order.id
        const taken = new Set(s.transfers.map((t) => t.id))
        for (let n = 2; taken.has(id); n++) id = `${order.id}-${n}`
        return {
          ...s,
          transfers: [{ ...order, id }, ...s.transfers],
          stockedLines: { ...s.stockedLines, [event.id]: stocked },
          statusOverrides: { ...s.statusOverrides, [event.id]: 'stocking' },
        }
      })
      return order
    },
    [service],
  )

  const recordSale = useCallback((input: RecordSaleInput): Sale => {
    const saleValue = input.unitPrice * input.units
    const cost = input.unitCost * input.units
    const sale: Sale = {
      id: `SALE-${Date.now().toString(36).slice(-6).toUpperCase()}`,
      eventId: input.event.id,
      ts: new Date().toISOString(),
      itemNumber: input.itemNumber,
      styleName: input.styleName,
      units: input.units,
      unitPrice: input.unitPrice,
      discountPct: input.discountPct,
      saleValue,
      cost,
      margin: saleValue - cost,
      shopperType: input.shopperType ?? 'new',
      emailCaptured: input.emailCaptured ?? false,
    }
    // Post to the service (mock no-op); keep the sale locally regardless.
    void service.recordSale(input.event.id, sale)
    setState((s) => ({ ...s, sales: [sale, ...s.sales] }))
    return sale
  }, [service])

  const returnRemaining = useCallback(
    async (
      event: PopupEvent,
      removals: ReturnRemoval[],
      opts?: { full?: boolean },
    ): Promise<TransferOrder> => {
      const picked = removals.filter((r) => r.units > 0)
      // Feed the service line-shaped records where on-hand = the quantity to send.
      const svcLines: PopupInventoryLine[] = picked.map((r) => ({
        ...r.line,
        unitsOnHand: r.units,
      }))
      const result = await service.returnRemaining({ event, lines: svcLines })
      const full = opts?.full ?? false
      const order: TransferOrder = {
        id: result.transferOrderNumber,
        direction: 'return',
        eventId: event.id,
        eventName: event.name,
        fromWarehouseId: result.fromWarehouseId,
        toWarehouseId: result.toWarehouseId,
        lineCount: result.lineCount,
        totalUnits: result.totalUnits,
        totalValue: result.totalValue,
        cartons: cartonCount(result.totalUnits),
        status: 'created',
        createdAtIso: result.createdAtIso,
        closesEvent: full,
        live: result.live,
      }
      setState((s) => {
        let id = order.id
        const taken = new Set(s.transfers.map((t) => t.id))
        for (let n = 2; taken.has(id); n++) id = `${order.id}-${n}`
        // Accumulate the returned quantities to draw down popup on-hand.
        const evReturns = { ...(s.returns[event.id] ?? {}) }
        for (const r of picked)
          evReturns[r.line.itemNumber] = (evReturns[r.line.itemNumber] ?? 0) + r.units
        // A full return moves the event to closing; a partial keeps its status.
        const statusOverrides = full
          ? { ...s.statusOverrides, [event.id]: 'closing' as PopupStatus }
          : s.statusOverrides
        return {
          ...s,
          transfers: [{ ...order, id }, ...s.transfers],
          returns: { ...s.returns, [event.id]: evReturns },
          statusOverrides,
        }
      })
      return order
    },
    [service],
  )

  const advanceStatus = useCallback((id: string) => {
    setState((s) => {
      let overrides = s.statusOverrides
      const transfers = s.transfers.map((t) => {
        if (t.id !== id) return t
        const idx = TRANSFER_FLOW.indexOf(t.status)
        const next = TRANSFER_FLOW[Math.min(idx + 1, TRANSFER_FLOW.length - 1)]
        const advanced: TransferOrder = {
          ...t,
          status: next,
          receivedAtIso:
            next === 'received'
              ? t.receivedAtIso ?? new Date().toISOString()
              : t.receivedAtIso,
        }
        if (next === 'received') overrides = statusAfterReceipt(advanced, overrides)
        return advanced
      })
      return { ...s, transfers, statusOverrides: overrides }
    })
  }, [])

  const receiveTransfer = useCallback((id: string) => {
    setState((s) => {
      let overrides = s.statusOverrides
      const transfers = s.transfers.map((t) => {
        if (t.id !== id) return t
        const received: TransferOrder = {
          ...t,
          status: 'received',
          receivedAtIso: t.receivedAtIso ?? new Date().toISOString(),
        }
        overrides = statusAfterReceipt(received, overrides)
        return received
      })
      return { ...s, transfers, statusOverrides: overrides }
    })
  }, [])

  const setEventStatus = useCallback((eventId: string, status: PopupStatus) => {
    setState((s) => ({
      ...s,
      statusOverrides: { ...s.statusOverrides, [eventId]: status },
    }))
  }, [])

  const setAllocationEdit = useCallback(
    (eventId: string, lines: AllocationLine[]) => {
      setState((s) => ({
        ...s,
        allocationEdits: { ...s.allocationEdits, [eventId]: lines },
      }))
    },
    [],
  )

  const clearAllocationEdit = useCallback((eventId: string) => {
    setState((s) => {
      const next = { ...s.allocationEdits }
      delete next[eventId]
      return { ...s, allocationEdits: next }
    })
  }, [])

  const clearAll = useCallback(() => setState(EMPTY), [])

  const value = useMemo<TransfersContextValue>(
    () => ({
      customEvents: state.customEvents,
      transfers: state.transfers,
      stockedLines: state.stockedLines,
      sales: state.sales,
      statusOverrides: state.statusOverrides,
      allocationEdits: state.allocationEdits,
      returns: state.returns,
      addEvent,
      reserveAndStock,
      recordSale,
      returnRemaining,
      advanceStatus,
      receiveTransfer,
      setEventStatus,
      setAllocationEdit,
      clearAllocationEdit,
      clearAll,
    }),
    [
      state,
      addEvent,
      reserveAndStock,
      recordSale,
      returnRemaining,
      advanceStatus,
      receiveTransfer,
      setEventStatus,
      setAllocationEdit,
      clearAllocationEdit,
      clearAll,
    ],
  )

  return (
    <TransfersContext.Provider value={value}>
      {children}
    </TransfersContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTransfers(): TransfersContextValue {
  const ctx = useContext(TransfersContext)
  if (!ctx) throw new Error('useTransfers must be used within a TransfersProvider')
  return ctx
}
