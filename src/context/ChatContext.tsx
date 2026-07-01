import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { ChatMessage } from '../models/chat'
import type { PopupEvent } from '../models/types'
import type { AgentData } from '../lib/agentTools'
import { runHeuristic } from '../lib/heuristicAgent'
import { runAzure } from '../lib/azureAgent'
import { useConfig } from './ConfigContext'
import { usePopups } from './PopupInventoryContext'
import { useTransfers } from './TransfersContext'

interface ChatContextValue {
  open: boolean
  setOpen: (open: boolean) => void
  toggle: () => void
  messages: ChatMessage[]
  streaming: boolean
  provider: 'heuristic' | 'azure'
  send: (question: string) => void
  stop: () => void
  clear: () => void
  /** Confirm a draft card → run the corresponding D365 action. */
  confirmCard: (messageId: string) => Promise<void>
}

const ChatContext = createContext<ChatContextValue | null>(null)

let seq = 0
const newId = () => `m${++seq}`

const GREETING: ChatMessage = {
  id: 'greeting',
  role: 'assistant',
  text: "I'm your popup assistant. Ask me how a popup is tracking, compare events by sell-through — or say \"build an allocation for Miami from last year's sellers\" and I'll draft it.",
}

/** Display name for an event's venue (host name or venue type). */
function venueLabel(event: PopupEvent, hostName?: string): string {
  if (hostName) return hostName
  return event.venueType === 'fashion-event'
    ? 'Fashion event'
    : event.venueType === 'standalone'
      ? 'Standalone'
      : 'Department store'
}

export function ChatProvider({ children }: { children: ReactNode }) {
  const { config } = useConfig()
  const { metrics, dcCatalog, inventoryFor, salesFor, eventById, hostById } =
    usePopups()
  const { transfers, reserveAndStock, recordSale, returnRemaining, receiveTransfer } =
    useTransfers()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([GREETING])
  const [streaming, setStreaming] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  const provider = config.agent.provider

  const data = useMemo<AgentData>(
    () => ({
      metrics,
      dcCatalog,
      transfers,
      templates: config.templates,
      inventoryFor,
      salesFor,
      hostName: (event) => venueLabel(event, hostById(event.hostId)?.name),
      config,
    }),
    [metrics, dcCatalog, transfers, inventoryFor, salesFor, hostById, config],
  )

  const patchMessage = useCallback(
    (id: string, patch: Partial<ChatMessage>) =>
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m))),
    [],
  )
  const appendText = useCallback(
    (id: string, delta: string) =>
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, text: m.text + delta } : m)),
      ),
    [],
  )

  const send = useCallback(
    (question: string) => {
      const trimmed = question.trim()
      if (!trimmed || streaming) return

      const userMsg: ChatMessage = { id: newId(), role: 'user', text: trimmed }
      const assistantId = newId()
      const placeholder: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        text: '',
        streaming: true,
      }
      const history = messages.filter((m) => m.id !== 'greeting')
      setMessages((prev) => [...prev, userMsg, placeholder])
      setStreaming(true)

      const controller = new AbortController()
      abortRef.current = controller

      const run = async () => {
        try {
          if (provider === 'azure') {
            const reply = await runAzure({
              question: trimmed,
              history,
              data,
              azure: config.agent.azure,
              onToken: (delta) => appendText(assistantId, delta),
              signal: controller.signal,
            })
            patchMessage(assistantId, {
              text: reply.text,
              tools: reply.tools,
              card: reply.card,
              streaming: false,
            })
          } else {
            const reply = runHeuristic(trimmed, data)
            await revealText(reply.text, (d) => appendText(assistantId, d), controller.signal)
            patchMessage(assistantId, {
              tools: reply.tools,
              card: reply.card,
              streaming: false,
            })
          }
        } catch (err) {
          if (controller.signal.aborted) {
            patchMessage(assistantId, { streaming: false })
          } else {
            patchMessage(assistantId, {
              text:
                err instanceof Error ? err.message : 'Something went wrong answering that.',
              error: true,
              streaming: false,
            })
          }
        } finally {
          if (abortRef.current === controller) abortRef.current = null
          setStreaming(false)
        }
      }
      void run()
    },
    [streaming, messages, provider, data, config.agent.azure, appendText, patchMessage],
  )

  const stop = useCallback(() => {
    abortRef.current?.abort()
    setStreaming(false)
  }, [])

  const clear = useCallback(() => {
    abortRef.current?.abort()
    setMessages([GREETING])
    setStreaming(false)
  }, [])

  const confirmCard = useCallback(
    async (messageId: string) => {
      const msg = messages.find((m) => m.id === messageId)
      const card = msg?.card
      if (!card || card.status === 'submitting' || card.status === 'created') return

      patchMessage(messageId, { card: { ...card, status: 'submitting', error: undefined } })

      try {
        if (card.kind === 'allocation') {
          const event = eventById(card.eventId)
          if (!event) throw new Error('Event not found.')
          const order = await reserveAndStock(event, card.lines)
          patchMessage(messageId, {
            card: { ...card, status: 'created', transferOrderNumber: order.id },
          })
        } else if (card.kind === 'sale') {
          const event = eventById(card.eventId)
          if (!event) throw new Error('Event not found.')
          const line = inventoryFor(card.eventId).find(
            (l) => l.itemNumber === card.itemNumber,
          )
          recordSale({
            event,
            itemNumber: card.itemNumber,
            styleName: card.styleName,
            units: card.units,
            unitPrice: card.unitPrice,
            discountPct: card.discountPct,
            unitCost: line?.unitCost ?? Math.round(card.unitPrice * 0.3),
            shopperType: 'new',
            emailCaptured: true,
          })
          patchMessage(messageId, { card: { ...card, status: 'created' } })
        } else if (card.kind === 'return') {
          const event = eventById(card.eventId)
          if (!event) throw new Error('Event not found.')
          const removals = inventoryFor(card.eventId)
            .filter((l) => l.unitsOnHand > 0)
            .map((line) => ({ line, units: line.unitsOnHand }))
          const order = await returnRemaining(event, removals, { full: true })
          patchMessage(messageId, {
            card: { ...card, status: 'created', transferOrderNumber: order.id },
          })
        } else {
          // receive-transfer
          receiveTransfer(card.transferId)
          patchMessage(messageId, { card: { ...card, status: 'created' } })
        }
      } catch (err) {
        patchMessage(messageId, {
          card: {
            ...card,
            status: 'error',
            error: err instanceof Error ? err.message : 'Action failed.',
          },
        })
      }
    },
    [messages, eventById, inventoryFor, reserveAndStock, recordSale, returnRemaining, receiveTransfer, patchMessage],
  )

  const value = useMemo<ChatContextValue>(
    () => ({
      open,
      setOpen,
      toggle: () => setOpen((o) => !o),
      messages,
      streaming,
      provider,
      send,
      stop,
      clear,
      confirmCard,
    }),
    [open, messages, streaming, provider, send, stop, clear, confirmCard],
  )

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>
}

/** Reveal heuristic text word-by-word for a streaming feel. */
async function revealText(
  text: string,
  emit: (delta: string) => void,
  signal: AbortSignal,
) {
  const tokens = text.match(/\S+\s*/g) ?? [text]
  for (const tok of tokens) {
    if (signal.aborted) return
    emit(tok)
    await new Promise((r) => setTimeout(r, 16))
  }
}

// eslint-disable-next-line react-refresh/only-export-components
export function useChat(): ChatContextValue {
  const ctx = useContext(ChatContext)
  if (!ctx) throw new Error('useChat must be used within a ChatProvider')
  return ctx
}
