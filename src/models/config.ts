import type { AllocationTemplate, Host } from './types'
import { ALLOCATION_TEMPLATES } from '../data/mockData'

/** How the app sources data and executes transfers. */
export type DataMode = 'mock' | 'live'

/** Connection + company context for the D365 F&SC environment. */
export interface D365Connection {
  /** Environment URL, e.g. https://vince.operations.dynamics.com */
  baseUrl: string
  /** Azure AD tenant (directory) id. */
  tenantId: string
  /** Azure AD application (client) id for the OAuth app registration. */
  clientId: string
  /** Legal entity / company (DataAreaId), e.g. "VINC". */
  dataAreaId: string
  /** D365 InventLocationId for the source distribution center. */
  mainDcWarehouseId: string
  /** Friendly name for the source DC, used in pick lists + UI. */
  mainDcName: string
}

/** Which backend answers chat questions. */
export type AgentProvider = 'heuristic' | 'azure'

/**
 * Azure OpenAI (in Azure AI Foundry) connection for the chat assistant.
 *
 * SECURITY: `apiKey` here is a BYO-key convenience for the static demo only —
 * it lives in browser localStorage and is sent directly to Azure OpenAI from
 * the browser. Use a throwaway/spending-capped key, never a production secret.
 * For production, route chat through the Azure Function proxy instead (the key
 * stays server-side). See docs/FUTURE-INTEGRATION.md.
 */
export interface AzureOpenAIConfig {
  /** Resource endpoint, e.g. https://my-aoai.openai.azure.com */
  endpoint: string
  /** Deployment name of the chat model (e.g. a GPT-4.1 / GPT-4o deployment). */
  deployment: string
  /** REST API version, e.g. 2024-10-21. */
  apiVersion: string
  /** Demo-only key (see security note above). */
  apiKey: string
}

export interface AgentConfig {
  provider: AgentProvider
  azure: AzureOpenAIConfig
}

/** Full persisted application configuration. */
export interface AppConfig {
  mode: DataMode
  connection: D365Connection
  agent: AgentConfig
  /**
   * Department-store hosts added at runtime via Setup (the bundled hosts live
   * in the mock dataset). These persist to the browser and flow through the
   * whole app alongside the built-in hosts.
   */
  customHosts: Host[]
  /**
   * Allocation templates, managed in the Templates screen and persisted to the
   * browser. Seeded from the bundled set; New Popup and the assistant read from
   * here.
   */
  templates: AllocationTemplate[]
}

/** Sensible defaults so the demo runs immediately in mock mode. */
export const DEFAULT_CONFIG: AppConfig = {
  mode: 'mock',
  connection: {
    baseUrl: 'https://vince.operations.dynamics.com',
    tenantId: '',
    clientId: '',
    dataAreaId: 'VINC',
    mainDcWarehouseId: 'DC-MAIN',
    mainDcName: 'Vince Main Distribution Center (NJ)',
  },
  agent: {
    provider: 'heuristic',
    azure: {
      endpoint: '',
      deployment: '',
      apiVersion: '2024-10-21',
      apiKey: '',
    },
  },
  customHosts: [],
  // Deep-cloned so edits never mutate the bundled seed.
  templates: ALLOCATION_TEMPLATES.map((t) => ({
    ...t,
    lines: t.lines.map((l) => ({ ...l })),
  })),
}

export const CONFIG_STORAGE_KEY = 'vince-popup-agent.config.v1'
