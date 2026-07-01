import type { AgentReply } from '../models/chat'
import {
  executeTool,
  resolveCategory,
  resolveEvent,
  resolveSeason,
  type AgentData,
} from './agentTools'

const TOOL_LABELS: Record<string, string> = {
  get_events_summary: 'Events summary',
  compare_events: 'Compared events',
  get_event_details: 'Event details',
  query_inventory: 'Queried inventory',
  draft_allocation: 'Drafted allocation',
  record_sale: 'Recorded sale',
  return_remaining: 'Drafted return',
  list_transfers: 'Listed transfers',
}

/**
 * Offline rule-based agent. Maps the question to a single tool + arguments,
 * runs it against the real data, and returns the tool's summary as the answer.
 * No network, no key — the demo's default so the chat always works.
 */
export function runHeuristic(question: string, data: AgentData): AgentReply {
  const q = question.toLowerCase()
  const has = (...words: string[]) => words.some((w) => q.includes(w))

  const event = resolveEvent(question, data)
  const category = resolveCategory(question)
  const season = resolveSeason(question)

  const metric: 'value' | 'units' = /\b(unit|units|piece|pieces|qty|quantity)\b/.test(q)
    ? 'units'
    : 'value'

  // 0a) Allocation intent.
  if (has('allocat', 'stock the', 'stock it', 'build an', 'build the', 'assort', 'plan for')) {
    if (!event) {
      return {
        text:
          'Which popup should I build an allocation for? For example: "build an allocation for Miami from last year\'s sellers" or "stock the Nordstrom SF popup from the Summer Core template."',
        tools: [],
      }
    }
    if (has('template')) {
      return reply('draft_allocation', { event: question, template: question }, data)
    }
    if (has('previous', 'last year', 'last event', 'past event', 'sellers', 'best seller', 'top seller')) {
      return reply('draft_allocation', { event: question, previousEvent: 'previous' }, data)
    }
    return reply('draft_allocation', { event: question }, data)
  }

  // 0b) Return / teardown intent.
  if (has('return', 'leftover', 'left over', 'remaining stock', 'teardown', 'tear down', 'send back', 'pull back', 'close out', 'close the')) {
    if (!event) {
      return {
        text:
          'Which popup should I return the leftovers from? For example: "return everything left at Saks."',
        tools: [],
      }
    }
    return reply('return_remaining', { event: question }, data)
  }

  // 0c) Record a sale.
  if (has('record a sale', 'record sale', 'ring up', 'ring a', 'sold ', 'sell ', ' sale of', 'just sold')) {
    if (!event) {
      return {
        text:
          'Which popup is the sale from, and which style? e.g. "record a sale of 3 Tiered Midi Dress at the Saks popup."',
        tools: [],
      }
    }
    const discountPct = Number(q.match(/(\d{1,2})\s*%/)?.[1]) || undefined
    const unitsMatch = q.match(/\b(\d{1,3})\b(?!\s*%)/)
    const saleUnits = unitsMatch ? Number(unitsMatch[1]) : 1
    return reply(
      'record_sale',
      { event: question, style: question, units: saleUnits, discountPct },
      data,
    )
  }

  // 1) List / track transfers.
  const toRef = question.match(/\bTO-[A-Z0-9-]+/i)?.[0]
  if (
    has('tracking', 'pick list', 'in transit') ||
    ((has('transfer', 'transfers') || toRef) &&
      has('status', 'track', 'list', 'show', 'open', 'received', 'how many', 'what', 'which'))
  ) {
    return reply('list_transfers', {}, data)
  }

  // 2) Explicit grouping questions.
  if (has('by day', 'per day', 'daily', 'trend', 'by date')) {
    return reply('query_inventory', { groupBy: 'day', metric, event: event ? question : undefined }, data)
  }
  if (has('category', 'categories') && has('which', 'top', 'most', 'breakdown', 'by ')) {
    return reply('query_inventory', { groupBy: 'category', metric, event: event ? question : undefined, season }, data)
  }
  if (has('style', 'styles', 'sku', 'best seller', 'best-seller', 'top item', 'bestseller') && !event) {
    return reply('query_inventory', { groupBy: 'style', metric, category, season, limit: 6 }, data)
  }

  // 3) Ranking / comparison across events.
  if (
    !event &&
    has('compare', 'rank', 'ranking', 'most', 'highest', 'largest', 'biggest', 'leading', 'leader', 'best popup', 'top popup', 'which popup', 'worst', 'which event')
  ) {
    const compMetric = has('margin')
      ? q.includes('%')
        ? 'marginPct'
        : 'margin'
      : has('sell-through', 'sellthrough', 'sell through', 'sell thru')
        ? 'sellThrough'
        : metric === 'units'
          ? 'units'
          : 'revenue'
    return reply('compare_events', { metric: compMetric }, data)
  }

  // 4) Event-specific.
  if (event) {
    if (category || has('style', 'styles', 'sku', 'best seller', 'remaining', 'on hand', 'on-hand', 'left')) {
      return reply(
        'query_inventory',
        { groupBy: category ? 'style' : 'style', metric, event: question, category, season, limit: 6 },
        data,
      )
    }
    return reply('get_event_details', { event: question }, data)
  }

  // 5) Category/season filter without an event → see which popups hold it.
  if (category || season) {
    return reply('query_inventory', { groupBy: 'event', metric, category, season }, data)
  }

  // 6) Portfolio / totals.
  if (has('portfolio', 'summary', 'overall', 'all popups', 'total', 'altogether', 'everything', 'how are', 'how many', 'how much')) {
    return reply('get_events_summary', {}, data)
  }

  // 7) Fallback — overall picture + a nudge.
  const base = reply('get_events_summary', {}, data)
  return {
    ...base,
    text:
      base.text +
      '\n\nTry: "how is the Saks popup tracking?", "compare popups by sell-through", or "build an allocation for Miami from last year\'s sellers".',
  }
}

function reply(
  name: string,
  args: Record<string, unknown>,
  data: AgentData,
): AgentReply {
  const result = executeTool(name, args, data)
  return {
    text: result.summary,
    tools: [{ name, label: TOOL_LABELS[name] ?? name }],
    card: result.card,
  }
}
