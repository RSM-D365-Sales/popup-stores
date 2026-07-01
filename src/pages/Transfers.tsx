import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useTransfers } from '../context/TransfersContext'
import { usePopups } from '../context/PopupInventoryContext'
import { useConfig } from '../context/ConfigContext'
import {
  DIRECTION_LABEL,
  TRANSFER_FLOW,
  TRANSFER_STATUS_LABEL,
  type TransferOrder,
} from '../models/operations'
import { money, units, dateLong, todayIso } from '../lib/format'
import { buildLabels, printLabels, seedFromString } from '../lib/shipping'
import { BrandLogo, type Brand } from '../components/BrandLogo'
import { EmptyState } from '../components/ui/States'

const AS_OF = todayIso()

export function TransfersPage() {
  const { transfers, advanceStatus, receiveTransfer, clearAll } = useTransfers()
  const { eventById, hostById } = usePopups()
  const { config } = useConfig()

  const kpis = useMemo(() => {
    const outbound = transfers.filter((t) => t.direction === 'outbound').length
    const ret = transfers.filter((t) => t.direction === 'return').length
    const open = transfers.filter((t) => t.status !== 'received').length
    const inTransitUnits = transfers
      .filter((t) => t.status === 'picking' || t.status === 'shipped')
      .reduce((s, t) => s + t.totalUnits, 0)
    return { outbound, ret, open, inTransitUnits }
  }, [transfers])

  function brandFor(t: TransferOrder): Brand {
    const event = eventById(t.eventId)
    const host = event ? hostById(event.hostId) : undefined
    if (host) return host
    return { name: t.eventName, code: 'POP', accent: event?.accent ?? '#8a7b52' }
  }

  function labelsFor(t: TransferOrder) {
    const outbound = t.direction === 'outbound'
    return buildLabels({
      fromName: outbound ? config.connection.mainDcName : t.eventName,
      fromWarehouse: t.fromWarehouseId,
      toName: outbound ? t.eventName : config.connection.mainDcName,
      toWarehouse: t.toWarehouseId,
      totalUnits: t.totalUnits,
      reference: t.id,
      seed: seedFromString(t.id),
      dateLabel: dateLong(t.createdAtIso),
    })
  }

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <div className="eyebrow">Operations · as of {AS_OF}</div>
          <h1>Transfers</h1>
          <p className="page__lede soft">
            Stocking transfers (DC → popup) and return transfers (popup → DC) through
            their lifecycle. Receiving an outbound transfer opens the popup; receiving a
            return closes it.
          </p>
        </div>
        {transfers.length > 0 && (
          <button className="btn btn--ghost btn--sm" onClick={clearAll}>
            Clear all
          </button>
        )}
      </header>

      <section className="kpis">
        <Kpi label="Stocking transfers" value={String(kpis.outbound)} sub="DC → popup" />
        <Kpi label="Return transfers" value={String(kpis.ret)} sub="popup → DC" />
        <Kpi label="Open" value={String(kpis.open)} sub="not yet received" />
        <Kpi
          label="Units in transit"
          value={units(kpis.inTransitUnits)}
          sub="picking + shipped"
        />
      </section>

      <section className="card panel">
        <div className="panel__head">
          <div className="eyebrow">Transfer orders</div>
          <div className="muted" style={{ fontSize: '0.85rem' }}>
            {transfers.length} total
          </div>
        </div>

        {transfers.length === 0 ? (
          <EmptyState
            title="No transfers yet"
            hint="Confirm an allocation in New Popup, or ask the assistant to draft one."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Popup</th>
                  <th>Transfer order</th>
                  <th>Direction</th>
                  <th className="th-right">Units</th>
                  <th className="th-right">Value</th>
                  <th className="th-center">Cartons</th>
                  <th>Status</th>
                  <th aria-label="Actions"></th>
                </tr>
              </thead>
              <tbody>
                {transfers.map((t) => {
                  const idx = TRANSFER_FLOW.indexOf(t.status)
                  const next = TRANSFER_FLOW[idx + 1]
                  return (
                    <tr key={t.id}>
                      <td>
                        <span className="mapping-partner">
                          <BrandLogo brand={brandFor(t)} size={26} rounded={5} />
                          <span>{t.eventName}</span>
                        </span>
                      </td>
                      <td className="numeric muted">{t.id}</td>
                      <td className="muted" style={{ fontSize: '0.8rem' }}>
                        <span className={`dir-tag dir-tag--${t.direction}`}>
                          {DIRECTION_LABEL[t.direction]}
                        </span>
                      </td>
                      <td className="td-right numeric">{units(t.totalUnits)}</td>
                      <td className="td-right numeric">{money(t.totalValue)}</td>
                      <td className="td-center numeric">{t.cartons}</td>
                      <td>
                        <span className={`status-pill status-pill--${t.status}`}>
                          {TRANSFER_STATUS_LABEL[t.status]}
                        </span>
                      </td>
                      <td className="td-right">
                        <div className="row gap-2" style={{ justifyContent: 'flex-end' }}>
                          <button
                            className="btn btn--ghost btn--sm"
                            onClick={() => printLabels(labelsFor(t))}
                          >
                            {t.direction === 'outbound' ? 'Pick list' : 'Labels'}
                          </button>
                          {next && (
                            <button
                              className="btn btn--sm"
                              onClick={() =>
                                next === 'received'
                                  ? receiveTransfer(t.id)
                                  : advanceStatus(t.id)
                              }
                            >
                              Mark {TRANSFER_STATUS_LABEL[next]}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="page__cta-row">
        <Link to="/new" className="btn btn--accent">
          + New popup
        </Link>
      </div>
    </div>
  )
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card kpi">
      <div className="eyebrow">{label}</div>
      <div className="kpi__value numeric">{value}</div>
      {sub && <div className="kpi__sub muted">{sub}</div>}
    </div>
  )
}
