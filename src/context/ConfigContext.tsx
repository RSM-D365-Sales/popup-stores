import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  CONFIG_STORAGE_KEY,
  DEFAULT_CONFIG,
  type AppConfig,
} from '../models/config'
import { ACCENTS, HOSTS } from '../data/mockData'
import type { AllocationTemplate, Host } from '../models/types'
import { createPopupService, type PopupService } from '../services'

/** Fields captured when onboarding a new department-store host from Setup. */
export interface NewHostInput {
  name: string
  /** Website or domain used to fetch the host's logo. Auto-derived if blank. */
  website?: string
  /** City / region label. */
  location?: string
}

/** Normalize a website/domain entry (or a name fallback) to a bare domain. */
function toDomain(website: string | undefined, name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]/g, '')
  const raw = website?.trim() || (slug ? `${slug}.com` : '')
  return raw
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .split('/')[0]
    .trim()
    .toLowerCase()
}

interface ConfigContextValue {
  config: AppConfig
  service: PopupService
  updateConfig: (patch: Partial<AppConfig>) => void
  updateConnection: (patch: Partial<AppConfig['connection']>) => void
  updateAgent: (patch: Partial<AppConfig['agent']>) => void
  updateAzure: (patch: Partial<AppConfig['agent']['azure']>) => void
  /** Onboard a new department-store host. */
  addHost: (input: NewHostInput) => Host
  /** Remove a runtime-added host. */
  removeHost: (hostId: string) => void
  /** Create a new (empty) allocation template; returns it. */
  addTemplate: (name?: string) => AllocationTemplate
  /** Patch a template by id. */
  updateTemplate: (id: string, patch: Partial<AllocationTemplate>) => void
  /** Delete a template. */
  removeTemplate: (id: string) => void
  /** Clone a template into a new one ("Copy of …"); returns the clone. */
  duplicateTemplate: (id: string) => AllocationTemplate | undefined
  /** Merge one template's lines into another (sum planned units on matches). */
  copyTemplateInto: (sourceId: string, targetId: string) => void
  resetConfig: () => void
}

/** Slug helper for template ids. */
function tplSlug(name: string): string {
  return name.toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 8) || 'TPL'
}

/** Merge two template line sets, summing planned units on matching SKUs. */
function mergeTemplateLines(
  base: AllocationTemplate['lines'],
  incoming: AllocationTemplate['lines'],
): AllocationTemplate['lines'] {
  const map = new Map(base.map((l) => [l.itemNumber, { ...l }]))
  for (const l of incoming) {
    const prev = map.get(l.itemNumber)
    if (prev) prev.plannedUnits += l.plannedUnits
    else map.set(l.itemNumber, { ...l })
  }
  return [...map.values()]
}

const ConfigContext = createContext<ConfigContextValue | null>(null)

function loadConfig(): AppConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY)
    if (!raw) return DEFAULT_CONFIG
    const parsed = JSON.parse(raw) as Partial<AppConfig>
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      connection: { ...DEFAULT_CONFIG.connection, ...parsed.connection },
      agent: {
        ...DEFAULT_CONFIG.agent,
        ...parsed.agent,
        azure: { ...DEFAULT_CONFIG.agent.azure, ...parsed.agent?.azure },
      },
      customHosts: parsed.customHosts ?? [],
      templates: parsed.templates ?? DEFAULT_CONFIG.templates,
    }
  } catch {
    return DEFAULT_CONFIG
  }
}

export function ConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AppConfig>(loadConfig)

  useEffect(() => {
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config))
    } catch {
      // Ignore quota / private-mode write failures — config still lives in memory.
    }
  }, [config])

  const value = useMemo<ConfigContextValue>(() => {
    const service = createPopupService(config)
    return {
      config,
      service,
      updateConfig: (patch) => setConfig((c) => ({ ...c, ...patch })),
      updateConnection: (patch) =>
        setConfig((c) => ({ ...c, connection: { ...c.connection, ...patch } })),
      updateAgent: (patch) =>
        setConfig((c) => ({ ...c, agent: { ...c.agent, ...patch } })),
      updateAzure: (patch) =>
        setConfig((c) => ({
          ...c,
          agent: { ...c.agent, azure: { ...c.agent.azure, ...patch } },
        })),
      addHost: (input) => {
        const code =
          input.name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'HOST'
        const taken = new Set([
          ...HOSTS.map((x) => x.id),
          ...config.customHosts.map((x) => x.id),
        ])
        let id = `HOST-${code}`
        for (let n = 2; taken.has(id); n++) id = `HOST-${code}-${n}`
        const accent =
          ACCENTS[(HOSTS.length + config.customHosts.length) % ACCENTS.length]
        const domain = toDomain(input.website, input.name)
        const host: Host = {
          id,
          name: input.name.trim(),
          code,
          location: input.location?.trim() || 'Added host',
          accent,
          domain: domain || undefined,
        }
        setConfig((c) => ({ ...c, customHosts: [...c.customHosts, host] }))
        return host
      },
      removeHost: (hostId) =>
        setConfig((c) => ({
          ...c,
          customHosts: c.customHosts.filter((h) => h.id !== hostId),
        })),
      addTemplate: (name) => {
        const label = (name?.trim() || 'New Template')
        const taken = new Set(config.templates.map((t) => t.id))
        let id = `TPL-${tplSlug(label)}`
        for (let n = 2; taken.has(id); n++) id = `TPL-${tplSlug(label)}-${n}`
        const tpl: AllocationTemplate = { id, name: label, description: '', lines: [] }
        setConfig((c) => ({ ...c, templates: [...c.templates, tpl] }))
        return tpl
      },
      updateTemplate: (id, patch) =>
        setConfig((c) => ({
          ...c,
          templates: c.templates.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        })),
      removeTemplate: (id) =>
        setConfig((c) => ({
          ...c,
          templates: c.templates.filter((t) => t.id !== id),
        })),
      duplicateTemplate: (id) => {
        const src = config.templates.find((t) => t.id === id)
        if (!src) return undefined
        const taken = new Set(config.templates.map((t) => t.id))
        let newId = `${src.id}-COPY`
        for (let n = 2; taken.has(newId); n++) newId = `${src.id}-COPY-${n}`
        const clone: AllocationTemplate = {
          id: newId,
          name: `Copy of ${src.name}`,
          description: src.description,
          lines: src.lines.map((l) => ({ ...l })),
        }
        setConfig((c) => ({ ...c, templates: [...c.templates, clone] }))
        return clone
      },
      copyTemplateInto: (sourceId, targetId) =>
        setConfig((c) => {
          const src = c.templates.find((t) => t.id === sourceId)
          if (!src || sourceId === targetId) return c
          return {
            ...c,
            templates: c.templates.map((t) =>
              t.id === targetId
                ? { ...t, lines: mergeTemplateLines(t.lines, src.lines) }
                : t,
            ),
          }
        }),
      resetConfig: () => setConfig(DEFAULT_CONFIG),
    }
  }, [config])

  return (
    <ConfigContext.Provider value={value}>{children}</ConfigContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useConfig(): ConfigContextValue {
  const ctx = useContext(ConfigContext)
  if (!ctx) throw new Error('useConfig must be used within a ConfigProvider')
  return ctx
}
