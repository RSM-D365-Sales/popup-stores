/** Lifecycle of a transfer order between the DC and a popup, either direction. */
export type TransferStatus = 'created' | 'picking' | 'shipped' | 'received'

/** Ordered status flow used to advance a transfer one step at a time. */
export const TRANSFER_FLOW: TransferStatus[] = [
  'created',
  'picking',
  'shipped',
  'received',
]

export const TRANSFER_STATUS_LABEL: Record<TransferStatus, string> = {
  created: 'Created',
  picking: 'Picking',
  shipped: 'In transit',
  received: 'Received',
}

/**
 * Direction of a transfer relative to the popup:
 *  - 'outbound' → DC ships stock TO the popup (the stocking transfer).
 *  - 'return'   → popup ships leftovers back to the DC (the teardown transfer).
 */
export type TransferDirection = 'outbound' | 'return'

export const DIRECTION_LABEL: Record<TransferDirection, string> = {
  outbound: 'Stocking · DC → popup',
  return: 'Return · popup → DC',
}

/** A transfer order, tracked from creation through receipt. */
export interface TransferOrder {
  /** D365 transfer order number (acts as the id). */
  id: string
  direction: TransferDirection
  eventId: string
  eventName: string
  fromWarehouseId: string
  toWarehouseId: string
  lineCount: number
  totalUnits: number
  totalValue: number
  /** Number of cartons / shipping labels generated. */
  cartons: number
  status: TransferStatus
  createdAtIso: string
  receivedAtIso?: string
  /** For a return: true when it clears the popup (moves the event to closed). */
  closesEvent?: boolean
  /** True when produced by the live D365 connector vs. the mock. */
  live: boolean
}
