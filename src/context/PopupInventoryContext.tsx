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
  DcCatalogItem,
  Host,
  PopupEvent,
  PopupInventoryLine,
  Sale,
} from '../models/types'
import {
  buildEventMetrics,
  portfolioTotals,
  type EventMetrics,
} from '../lib/aggregations'
import { useConfig } from './ConfigContext'
import { useTransfers } from './TransfersContext'

interface PopupInventoryContextValue {
  loading: boolean
  error: string | null
  events: PopupEvent[]
  hosts: Host[]
  dcCatalog: DcCatalogItem[]
  metrics: EventMetrics[]
  portfolio: ReturnType<typeof portfolioTotals>
  refresh: () => void
  eventById: (id: string) => PopupEvent | undefined
  hostById: (id?: string) => Host | undefined
  inventoryFor: (eventId: string) => PopupInventoryLine[]
  salesFor: (eventId: string) => Sale[]
  metricsFor: (eventId: string) => EventMetrics | undefined
  /** Current allocation as editable lines (manual override or derived). */
  allocationFor: (eventId: string) => AllocationLine[]
}

const PopupInventoryContext = createContext<PopupInventoryContextValue | null>(
  null,
)

/**
 * Apply session sales and returns to a base+stocked line set. Sales lower
 * on-hand and raise sold; returns lower on-hand and raise returned.
 */
function applyOverlays(
  lines: PopupInventoryLine[],
  sales: Sale[],
  returnsForEvent: Record<string, number>,
): PopupInventoryLine[] {
  const soldByItem = new Map<string, number>()
  for (const s of sales)
    soldByItem.set(s.itemNumber, (soldByItem.get(s.itemNumber) ?? 0) + s.units)
  return lines.map((l) => {
    const extraSold = soldByItem.get(l.itemNumber) ?? 0
    const extraReturned = returnsForEvent[l.itemNumber] ?? 0
    if (extraSold <= 0 && extraReturned <= 0) return l
    let onHand = l.unitsOnHand
    const moveSold = Math.min(extraSold, onHand)
    onHand -= moveSold
    const moveReturned = Math.min(extraReturned, onHand)
    onHand -= moveReturned
    return {
      ...l,
      unitsOnHand: onHand,
      unitsSold: l.unitsSold + moveSold,
      unitsReturned: l.unitsReturned + moveReturned,
    }
  })
}

export function PopupInventoryProvider({ children }: { children: ReactNode }) {
  const { service, config } = useConfig()
  const {
    customEvents,
    stockedLines,
    sales: newSales,
    statusOverrides,
    allocationEdits,
    returns,
  } = useTransfers()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [baseEvents, setBaseEvents] = useState<PopupEvent[]>([])
  const [hosts, setHosts] = useState<Host[]>([])
  const [dcCatalog, setDcCatalog] = useState<DcCatalogItem[]>([])
  const [baseInventory, setBaseInventory] = useState<
    Record<string, PopupInventoryLine[]>
  >({})
  const [baseSales, setBaseSales] = useState<Record<string, Sale[]>>({})
  const [nonce, setNonce] = useState(0)

  const refresh = useCallback(() => setNonce((n) => n + 1), [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)

    async function run() {
      const [events, hostList, catalog] = await Promise.all([
        service.getEvents(),
        service.getHosts(),
        service.getDcInventory(),
      ])
      const invEntries = await Promise.all(
        events.map(async (e) => [e.id, await service.getPopupInventory(e.id)] as const),
      )
      const saleEntries = await Promise.all(
        events.map(async (e) => [e.id, await service.getSales(e.id)] as const),
      )
      if (cancelled) return
      setBaseEvents(events)
      setHosts(hostList)
      setDcCatalog(catalog)
      setBaseInventory(Object.fromEntries(invEntries))
      setBaseSales(Object.fromEntries(saleEntries))
    }

    run()
      .catch((err: unknown) => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'Failed to load popup data.')
        setBaseEvents([])
        setHosts([])
        setDcCatalog([])
        setBaseInventory({})
        setBaseSales({})
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [service, nonce])

  // Merge base + custom events; apply runtime status overrides.
  const events = useMemo<PopupEvent[]>(() => {
    const byId = new Map<string, PopupEvent>()
    for (const e of baseEvents) byId.set(e.id, e)
    for (const e of customEvents) byId.set(e.id, e)
    return [...byId.values()].map((e) => ({
      ...e,
      status: statusOverrides[e.id] ?? e.status,
    }))
  }, [baseEvents, customEvents, statusOverrides])

  const inventoryMap = useMemo<Record<string, PopupInventoryLine[]>>(() => {
    const map: Record<string, PopupInventoryLine[]> = {}
    for (const e of events) {
      const base = baseInventory[e.id] ?? []
      const stocked = stockedLines[e.id] ?? []
      const combined = [...base, ...stocked]
      const eventNewSales = newSales.filter((s) => s.eventId === e.id)
      const returnsForEvent = returns[e.id] ?? {}
      const edit = allocationEdits[e.id]

      if (edit) {
        // Total sold/returned per style; on-hand, sold, and returned are
        // recomputed against the (manually adjusted) allocated quantity.
        const soldByItem = new Map<string, number>()
        for (const l of combined)
          soldByItem.set(l.itemNumber, (soldByItem.get(l.itemNumber) ?? 0) + l.unitsSold)
        for (const s of eventNewSales)
          soldByItem.set(s.itemNumber, (soldByItem.get(s.itemNumber) ?? 0) + s.units)

        map[e.id] = edit
          .filter(
            (ov) =>
              ov.plannedUnits > 0 ||
              (soldByItem.get(ov.itemNumber) ?? 0) > 0 ||
              (returnsForEvent[ov.itemNumber] ?? 0) > 0,
          )
          .map((ov) => {
            const A = ov.plannedUnits
            const sold = Math.min(A, soldByItem.get(ov.itemNumber) ?? 0)
            const returned = Math.min(A - sold, returnsForEvent[ov.itemNumber] ?? 0)
            return {
              id: `${e.id}-${ov.itemNumber}`,
              eventId: e.id,
              itemNumber: ov.itemNumber,
              styleName: ov.styleName,
              category: ov.category,
              season: ov.season,
              variant: ov.variant,
              unitCost: ov.unitCost,
              retailPrice: ov.retailPrice,
              unitsOnHand: Math.max(0, A - sold - returned),
              unitsSold: sold,
              unitsReturned: returned,
            }
          })
      } else {
        map[e.id] = applyOverlays(combined, eventNewSales, returnsForEvent)
      }
    }
    return map
  }, [events, baseInventory, stockedLines, newSales, allocationEdits, returns])

  const salesMap = useMemo<Record<string, Sale[]>>(() => {
    const map: Record<string, Sale[]> = {}
    for (const e of events) {
      const base = baseSales[e.id] ?? []
      const extra = newSales.filter((s) => s.eventId === e.id)
      map[e.id] = [...base, ...extra].sort((a, b) => (a.ts < b.ts ? -1 : 1))
    }
    return map
  }, [events, baseSales, newSales])

  const metrics = useMemo<EventMetrics[]>(
    () =>
      events.map((e) =>
        buildEventMetrics(e, inventoryMap[e.id] ?? [], salesMap[e.id] ?? []),
      ),
    [events, inventoryMap, salesMap],
  )

  const portfolio = useMemo(() => portfolioTotals(metrics), [metrics])

  const value = useMemo<PopupInventoryContextValue>(() => {
    const metricsById = new Map(metrics.map((m) => [m.event.id, m]))
    // `hosts` already includes runtime-added hosts (the service merges
    // config.customHosts in getHosts), so don't re-append them here.
    return {
      loading,
      error,
      events,
      hosts,
      dcCatalog,
      metrics,
      portfolio,
      refresh,
      eventById: (id) => events.find((e) => e.id === id),
      hostById: (id) => (id ? hosts.find((h) => h.id === id) : undefined),
      inventoryFor: (id) => inventoryMap[id] ?? [],
      salesFor: (id) => salesMap[id] ?? [],
      metricsFor: (id) => metricsById.get(id),
      allocationFor: (id) => {
        const existing = allocationEdits[id]
        if (existing) return existing
        // Derive editable allocation lines from the current effective inventory.
        return (inventoryMap[id] ?? []).map((l) => {
          const c = dcCatalog.find((x) => x.itemNumber === l.itemNumber)
          const allocated = l.unitsOnHand + l.unitsSold + l.unitsReturned
          return {
            id: `${id}-${l.itemNumber}`,
            eventId: id,
            itemNumber: l.itemNumber,
            styleName: l.styleName,
            category: l.category,
            season: l.season,
            variant: l.variant,
            unitCost: l.unitCost,
            retailPrice: l.retailPrice,
            plannedUnits: allocated,
            dcOnHand: c?.dcOnHand ?? allocated,
            source: 'manual',
          }
        })
      },
    }
  }, [
    loading,
    error,
    events,
    hosts,
    config.customHosts,
    dcCatalog,
    metrics,
    portfolio,
    refresh,
    inventoryMap,
    salesMap,
    allocationEdits,
  ])

  return (
    <PopupInventoryContext.Provider value={value}>
      {children}
    </PopupInventoryContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePopups(): PopupInventoryContextValue {
  const ctx = useContext(PopupInventoryContext)
  if (!ctx)
    throw new Error('usePopups must be used within a PopupInventoryProvider')
  return ctx
}
