import type { AllocationLine, AllocationSource } from './types'
import type { TransferDirection } from './operations'

/** Lifecycle of an action card the user can confirm from chat. */
export type CardStatus = 'proposed' | 'submitting' | 'created' | 'error'

/**
 * A proposed allocation surfaced inline in chat. The model can *draft* it
 * (read-only), but reserving stock + creating the outbound transfer order
 * always requires an explicit human click — keeping a person in the loop for
 * the ERP write.
 */
export interface AllocationCard {
  kind: 'allocation'
  eventId: string
  eventName: string
  /** Where the plan was seeded from (template name, previous event, …). */
  sourceLabel: string
  source: AllocationSource
  totalUnits: number
  /** Extended value at cost. */
  totalCost: number
  /** Extended value at retail. */
  totalRetail: number
  lineCount: number
  /** How many lines exceed DC on-hand — surfaced as a warning. */
  shortfallCount: number
  /** The concrete lines to reserve + stock on confirm. */
  lines: AllocationLine[]
  status: CardStatus
  transferOrderNumber?: string
  error?: string
}

/** A proposed sale rung out of a popup. */
export interface SaleCard {
  kind: 'sale'
  eventId: string
  eventName: string
  itemNumber: string
  styleName: string
  units: number
  unitPrice: number
  discountPct: number
  saleValue: number
  status: CardStatus
  error?: string
}

/** A proposed return of leftover stock, popup → DC. */
export interface ReturnCard {
  kind: 'return'
  eventId: string
  eventName: string
  totalUnits: number
  /** Extended value at cost of the remaining stock. */
  totalCost: number
  lineCount: number
  status: CardStatus
  transferOrderNumber?: string
  error?: string
}

/** A proposed pick + receipt of an existing transfer order. */
export interface ReceiveCard {
  kind: 'receive-transfer'
  transferId: string
  eventName: string
  direction: TransferDirection
  totalUnits: number
  lineCount: number
  status: CardStatus
  error?: string
}

export type ActionCard = AllocationCard | SaleCard | ReturnCard | ReceiveCard

/** A short trace of a tool the agent ran, shown as a chip under the answer. */
export interface ToolTrace {
  name: string
  label: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  tools?: ToolTrace[]
  card?: ActionCard
  /** True while tokens are still streaming into `text`. */
  streaming?: boolean
  /** True for an error bubble. */
  error?: boolean
}

/** What an agent returns for one user turn. */
export interface AgentReply {
  text: string
  tools: ToolTrace[]
  card?: ActionCard
}
