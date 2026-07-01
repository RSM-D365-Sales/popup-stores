import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useConfig } from '../context/ConfigContext'
import { usePopups } from '../context/PopupInventoryContext'
import { useTransfers } from '../context/TransfersContext'
import { useChat } from '../context/ChatContext'
import type { DataMode } from '../models/config'
import { BrandLogo } from '../components/BrandLogo'
import { units } from '../lib/format'

export function SetupPage() {
  const {
    config,
    updateConfig,
    updateConnection,
    updateAgent,
    updateAzure,
    addHost,
    removeHost,
    resetConfig,
  } = useConfig()
  const { hosts, refresh } = usePopups()
  const { transfers, sales, clearAll } = useTransfers()
  const { clear: clearChat } = useChat()

  const [showLiveWarning, setShowLiveWarning] = useState(false)
  const [showAddHost, setShowAddHost] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetDone, setResetDone] = useState(false)
  const [newHost, setNewHost] = useState({ name: '', website: '', location: '' })

  const customHostIds = new Set(config.customHosts.map((h) => h.id))

  function submitNewHost() {
    if (!newHost.name.trim()) return
    addHost(newHost)
    setNewHost({ name: '', website: '', location: '' })
    setShowAddHost(false)
  }

  function resetDemoData() {
    clearAll()
    refresh()
    clearChat()
    setConfirmReset(false)
    setResetDone(true)
  }

  function setMode(mode: DataMode) {
    if (mode === 'live') setShowLiveWarning(true)
    updateConfig({ mode })
  }

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <div className="eyebrow">Configuration</div>
          <h1>Setup</h1>
          <p className="page__lede soft">
            Set the D365 connection and source DC, manage department-store hosts and
            allocation templates, and choose the data source. Changes save automatically
            to this browser.
          </p>
        </div>
      </header>

      {/* Data mode */}
      <section className="card panel">
        <div className="panel__head">
          <div className="eyebrow">Data source</div>
        </div>
        <div className="mode-toggle">
          <button
            className={`mode-card${config.mode === 'mock' ? ' is-active' : ''}`}
            onClick={() => setMode('mock')}
          >
            <div className="mode-card__title">Demo · Mock data</div>
            <div className="mode-card__desc muted">
              Bundled sample popups + DC catalog. No connection required. Transfers are
              simulated. Recommended for demos.
            </div>
          </button>
          <button
            className={`mode-card${config.mode === 'live' ? ' is-active' : ''}`}
            onClick={() => setMode('live')}
          >
            <div className="mode-card__title">Live · D365 F&amp;SC</div>
            <div className="mode-card__desc muted">
              Reads DC + popup on-hand and writes transfer orders to D365. Requires the
              auth proxy / MSAL setup in the integration runbook.
            </div>
          </button>
        </div>
        {config.mode === 'live' && showLiveWarning && (
          <div className="notice notice--warn">
            <strong>Live mode is a scaffold.</strong> The connector throws until the
            OAuth + OData path is implemented. See{' '}
            <code>docs/FUTURE-INTEGRATION.md</code>. Switch back to Demo to keep the app
            populated.
          </div>
        )}
      </section>

      {/* Assistant */}
      <section className="card panel">
        <div className="panel__head">
          <div className="eyebrow">Assistant (chat agent)</div>
          <div className="muted" style={{ fontSize: '0.85rem' }}>
            How the right-side chat answers. Both modes query the same popup data.
          </div>
        </div>
        <div className="mode-toggle">
          <button
            className={`mode-card${config.agent.provider === 'heuristic' ? ' is-active' : ''}`}
            onClick={() => updateAgent({ provider: 'heuristic' })}
          >
            <div className="mode-card__title">Heuristic · offline</div>
            <div className="mode-card__desc muted">
              Rule-based answers over the popup data. No model, no key, always available.
              Great for demos.
            </div>
          </button>
          <button
            className={`mode-card${config.agent.provider === 'azure' ? ' is-active' : ''}`}
            onClick={() => updateAgent({ provider: 'azure' })}
          >
            <div className="mode-card__title">Azure OpenAI · Foundry</div>
            <div className="mode-card__desc muted">
              Natural-language chat via your Azure OpenAI deployment with function calling
              and streaming. BYO-key (demo).
            </div>
          </button>
        </div>
        {config.agent.provider === 'azure' && (
          <>
            <div className="notice notice--warn">
              <strong>BYO-key demo mode.</strong> This key is stored in your browser and
              sent directly to Azure OpenAI. Use a throwaway, spending-capped key — never
              a production secret. For production, point the endpoint at the Function
              proxy so the key stays server-side (see{' '}
              <code>docs/FUTURE-INTEGRATION.md</code>).
            </div>
            <div className="form-grid">
              <Field
                label="Azure OpenAI endpoint"
                value={config.agent.azure.endpoint}
                placeholder="https://my-aoai.openai.azure.com"
                onChange={(v) => updateAzure({ endpoint: v })}
              />
              <Field
                label="Deployment name"
                value={config.agent.azure.deployment}
                placeholder="gpt-4.1"
                onChange={(v) => updateAzure({ deployment: v })}
              />
              <Field
                label="API version"
                value={config.agent.azure.apiVersion}
                placeholder="2024-10-21"
                onChange={(v) => updateAzure({ apiVersion: v })}
              />
              <Field
                label="API key (demo only)"
                type="password"
                value={config.agent.azure.apiKey}
                placeholder="Throwaway key"
                onChange={(v) => updateAzure({ apiKey: v })}
              />
            </div>
          </>
        )}
      </section>

      {/* Connection */}
      <section className="card panel">
        <div className="panel__head">
          <div className="eyebrow">D365 environment</div>
          <div className="muted" style={{ fontSize: '0.85rem' }}>
            Used by the live connector. Secrets are never stored here — auth is brokered
            by the proxy / MSAL flow.
          </div>
        </div>
        <div className="form-grid">
          <Field
            label="Environment URL"
            value={config.connection.baseUrl}
            placeholder="https://vince.operations.dynamics.com"
            onChange={(v) => updateConnection({ baseUrl: v })}
          />
          <Field
            label="Legal entity (DataAreaId)"
            value={config.connection.dataAreaId}
            placeholder="VINC"
            onChange={(v) => updateConnection({ dataAreaId: v })}
          />
          <Field
            label="Azure AD tenant id"
            value={config.connection.tenantId}
            placeholder="00000000-0000-0000-0000-000000000000"
            onChange={(v) => updateConnection({ tenantId: v })}
          />
          <Field
            label="App (client) id"
            value={config.connection.clientId}
            placeholder="App registration client id"
            onChange={(v) => updateConnection({ clientId: v })}
          />
        </div>
      </section>

      {/* Source DC */}
      <section className="card panel">
        <div className="panel__head">
          <div className="eyebrow">Source distribution center</div>
          <div className="muted" style={{ fontSize: '0.85rem' }}>
            The warehouse stock is reserved from and returned to.
          </div>
        </div>
        <div className="form-grid">
          <Field
            label="Source DC warehouse id"
            value={config.connection.mainDcWarehouseId}
            placeholder="DC-MAIN"
            onChange={(v) => updateConnection({ mainDcWarehouseId: v })}
          />
          <Field
            label="Source DC display name"
            value={config.connection.mainDcName}
            placeholder="Vince Main Distribution Center"
            onChange={(v) => updateConnection({ mainDcName: v })}
          />
        </div>
      </section>

      {/* Hosts */}
      <section className="card panel">
        <div className="panel__head">
          <div className="eyebrow">Department-store hosts</div>
          <div className="muted" style={{ fontSize: '0.85rem' }}>
            Venues a popup can run inside. Logos are fetched at runtime by domain.
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Host</th>
                <th>Location</th>
                <th>Domain</th>
                <th aria-label="Actions"></th>
              </tr>
            </thead>
            <tbody>
              {hosts.map((h) => (
                <tr key={h.id}>
                  <td className="td-style">
                    <span className="mapping-partner">
                      <BrandLogo brand={h} size={24} rounded={5} />
                      <span>{h.name}</span>
                      {customHostIds.has(h.id) && <span className="mapping-tag">Added</span>}
                    </span>
                  </td>
                  <td className="muted">{h.location}</td>
                  <td className="muted numeric">{h.domain ?? '—'}</td>
                  <td className="td-center">
                    {customHostIds.has(h.id) && (
                      <button
                        className="icon-btn icon-btn--danger"
                        title={`Remove ${h.name}`}
                        onClick={() => removeHost(h.id)}
                      >
                        ✕
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {showAddHost ? (
          <div className="partner-add">
            <div className="partner-add__grid">
              <div className="field">
                <label>Host name</label>
                <input
                  className="input"
                  autoFocus
                  placeholder="e.g. Neiman Marcus"
                  value={newHost.name}
                  onChange={(e) => setNewHost((p) => ({ ...p, name: e.target.value }))}
                  onKeyDown={(e) => e.key === 'Enter' && submitNewHost()}
                />
              </div>
              <div className="field">
                <label>Website (for logo)</label>
                <input
                  className="input"
                  placeholder="auto from name"
                  value={newHost.website}
                  onChange={(e) => setNewHost((p) => ({ ...p, website: e.target.value }))}
                  onKeyDown={(e) => e.key === 'Enter' && submitNewHost()}
                />
              </div>
              <div className="field">
                <label>Location</label>
                <input
                  className="input"
                  placeholder="City, ST"
                  value={newHost.location}
                  onChange={(e) => setNewHost((p) => ({ ...p, location: e.target.value }))}
                  onKeyDown={(e) => e.key === 'Enter' && submitNewHost()}
                />
              </div>
            </div>
            <div className="partner-add__actions">
              <button
                className="btn btn--accent btn--sm"
                disabled={!newHost.name.trim()}
                onClick={submitNewHost}
              >
                Add host
              </button>
              <button
                className="btn btn--ghost btn--sm"
                onClick={() => {
                  setShowAddHost(false)
                  setNewHost({ name: '', website: '', location: '' })
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            className="btn btn--ghost btn--sm partner-add__toggle"
            onClick={() => setShowAddHost(true)}
          >
            + Add host
          </button>
        )}
      </section>

      {/* Allocation templates */}
      <section className="card panel">
        <div className="panel__head">
          <div className="eyebrow">Allocation templates</div>
          <div className="muted" style={{ fontSize: '0.85rem' }}>
            Reusable starter plans surfaced in New Popup and the assistant.
          </div>
        </div>
        <div className="reset-data__stat muted">
          {config.templates.length} template{config.templates.length === 1 ? '' : 's'} ·{' '}
          {units(config.templates.reduce((s, t) => s + t.lines.reduce((u, l) => u + l.plannedUnits, 0), 0))}{' '}
          planned units total
        </div>
        <div className="row gap-2">
          <Link to="/templates" className="btn btn--ghost btn--sm">
            Manage templates →
          </Link>
        </div>
      </section>

      {/* Demo data reset */}
      <section className="card panel">
        <div className="panel__head">
          <div className="eyebrow">Demo data</div>
          <div className="muted" style={{ fontSize: '0.85rem' }}>
            Remove every popup, transfer, and sale you created during the demo and restore
            the bundled dataset. Settings above are kept.
          </div>
        </div>
        <div className="reset-data">
          <div className="reset-data__stat muted">
            {transfers.length} transfer{transfers.length === 1 ? '' : 's'} ·{' '}
            {sales.length} sale{sales.length === 1 ? '' : 's'} recorded this session
          </div>
          {confirmReset ? (
            <div className="notice notice--warn reset-data__confirm">
              <strong>Reset demo data?</strong> Clears created popups, transfers, and
              sales, restores the bundled dataset, and clears the assistant chat. This
              can't be undone.
              <div className="reset-data__actions">
                <button className="btn btn--sm reset-data__danger" onClick={resetDemoData}>
                  Yes, reset everything
                </button>
                <button
                  className="btn btn--ghost btn--sm"
                  onClick={() => setConfirmReset(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              className="btn btn--ghost btn--sm reset-data__trigger"
              onClick={() => {
                setResetDone(false)
                setConfirmReset(true)
              }}
            >
              Reset demo data
            </button>
          )}
          {resetDone && !confirmReset && (
            <div className="notice notice--ok">
              Demo data reset — bundled events restored, transfers and sales cleared.
            </div>
          )}
        </div>
      </section>

      <div className="page__cta-row">
        <button className="btn btn--ghost" onClick={resetConfig}>
          Reset to defaults
        </button>
      </div>
    </div>
  )
}

function Field({
  label,
  value,
  placeholder,
  type = 'text',
  onChange,
}: {
  label: string
  value: string
  placeholder?: string
  type?: string
  onChange: (value: string) => void
}) {
  return (
    <div className="field">
      <label>{label}</label>
      <input
        className="input"
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}
