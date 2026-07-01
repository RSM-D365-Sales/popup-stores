import { useEffect, useMemo, useRef, useState } from 'react'
import { useConfig } from '../context/ConfigContext'
import { usePopups } from '../context/PopupInventoryContext'
import type {
  AllocationTemplate,
  DcCatalogItem,
  ProductCategory,
  Season,
} from '../models/types'
import { downloadTemplate, parseSpreadsheet } from '../lib/excel'
import { resolveCategory, resolveSeason } from '../lib/agentTools'
import { money, moneyCents, units } from '../lib/format'
import { CATEGORY_COLORS } from '../components/charts/StackedBar'
import { LoadingState, EmptyState } from '../components/ui/States'

type TemplateLine = AllocationTemplate['lines'][number]

/** Merge template lines, summing planned units on matching SKUs. */
function mergeTplLines(base: TemplateLine[], incoming: TemplateLine[]): TemplateLine[] {
  const map = new Map(base.map((l) => [l.itemNumber, { ...l }]))
  for (const l of incoming) {
    const prev = map.get(l.itemNumber)
    if (prev) prev.plannedUnits += l.plannedUnits
    else map.set(l.itemNumber, { ...l })
  }
  return [...map.values()]
}

export function TemplatesPage() {
  const { config, addTemplate, updateTemplate, removeTemplate, duplicateTemplate, copyTemplateInto } =
    useConfig()
  const { loading, dcCatalog } = usePopups()
  const templates = config.templates

  const [selectedId, setSelectedId] = useState(templates[0]?.id ?? '')
  const [banner, setBanner] = useState<string | null>(null)

  // Keep the selection valid as templates are added/removed.
  useEffect(() => {
    if (templates.length === 0) {
      if (selectedId) setSelectedId('')
    } else if (!templates.some((t) => t.id === selectedId)) {
      setSelectedId(templates[0].id)
    }
  }, [templates, selectedId])

  const selected = templates.find((t) => t.id === selectedId)

  const catalogByItem = useMemo(
    () => new Map(dcCatalog.map((c) => [c.itemNumber, c])),
    [dcCatalog],
  )

  function totalUnits(t: AllocationTemplate) {
    return t.lines.reduce((s, l) => s + l.plannedUnits, 0)
  }

  if (loading) return <LoadingState label="Loading catalog…" />

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <div className="eyebrow">Configuration</div>
          <h1>Allocation Templates</h1>
          <p className="page__lede soft">
            Reusable starter plans for stocking a popup. Edit quantities, add or remove
            styles, duplicate a template, or copy one template's lines into another. New
            Popup and the assistant read from here.
          </p>
        </div>
        <button
          className="btn btn--accent"
          onClick={() => {
            const t = addTemplate()
            setSelectedId(t.id)
            setBanner(`Created "${t.name}". Add styles to it below.`)
          }}
        >
          + New template
        </button>
      </header>

      {banner && (
        <div className="notice notice--ok">
          <span>✓ {banner}</span>
          <button className="icon-btn" onClick={() => setBanner(null)} title="Dismiss">
            ✕
          </button>
        </div>
      )}

      {templates.length === 0 ? (
        <EmptyState
          title="No templates"
          hint="Create one to get started, or reset to defaults in Setup."
        />
      ) : (
        <div className="tpl-manager">
          {/* List */}
          <aside className="tpl-list card">
            {templates.map((t) => (
              <button
                key={t.id}
                className={`tpl-list__item${t.id === selectedId ? ' is-active' : ''}`}
                onClick={() => setSelectedId(t.id)}
              >
                <div className="tpl-list__name">{t.name}</div>
                <div className="tpl-list__meta muted numeric">
                  {t.lines.length} styles · {units(totalUnits(t))} units
                </div>
              </button>
            ))}
          </aside>

          {/* Editor */}
          {selected ? (
            <TemplateEditor
              key={selected.id}
              template={selected}
              templates={templates}
              catalog={dcCatalog}
              catalogByItem={catalogByItem}
              onPatch={(patch) => updateTemplate(selected.id, patch)}
              onDelete={() => {
                removeTemplate(selected.id)
                setBanner(`Deleted "${selected.name}".`)
              }}
              onDuplicate={() => {
                const clone = duplicateTemplate(selected.id)
                if (clone) {
                  setSelectedId(clone.id)
                  setBanner(`Duplicated into "${clone.name}".`)
                }
              }}
              onCopyInto={(targetId) => {
                const target = templates.find((t) => t.id === targetId)
                copyTemplateInto(selected.id, targetId)
                setBanner(`Copied ${selected.name}'s lines into "${target?.name}".`)
              }}
              onNote={setBanner}
            />
          ) : (
            <EmptyState title="Select a template" hint="Pick one from the list to edit it." />
          )}
        </div>
      )}

      <section className="card panel">
        <div className="panel__head">
          <div className="eyebrow">Build from a spreadsheet</div>
          <div className="muted" style={{ fontSize: '0.85rem' }}>
            Download the template, fill in the columns (Item Number · Style · Category ·
            Season · Variant · Unit Cost · Retail Price · Units), then{' '}
            <strong>Import Excel / CSV</strong> into a template above — or upload it in New
            Popup. Everything is parsed in your browser.
          </div>
        </div>
        <div className="row gap-2">
          <button className="btn btn--ghost btn--sm" onClick={() => downloadTemplate('xlsx')}>
            Download upload template (.xlsx)
          </button>
          <button className="btn btn--ghost btn--sm" onClick={() => downloadTemplate('csv')}>
            .csv
          </button>
        </div>
      </section>
    </div>
  )
}

function TemplateEditor({
  template,
  templates,
  catalog,
  catalogByItem,
  onPatch,
  onDelete,
  onDuplicate,
  onCopyInto,
  onNote,
}: {
  template: AllocationTemplate
  templates: AllocationTemplate[]
  catalog: DcCatalogItem[]
  catalogByItem: Map<string, DcCatalogItem>
  onPatch: (patch: Partial<AllocationTemplate>) => void
  onDelete: () => void
  onDuplicate: () => void
  onCopyInto: (targetId: string) => void
  onNote: (msg: string) => void
}) {
  const [addSku, setAddSku] = useState('')
  const [addUnits, setAddUnits] = useState('24')
  const [copyTarget, setCopyTarget] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  async function handleImport(file: File) {
    try {
      const rows = await parseSpreadsheet(file)
      const incoming: TemplateLine[] = []
      let unknown = 0
      let errors = 0
      for (const row of rows) {
        if (row.rowError) {
          errors++
          continue
        }
        const c = catalog.find(
          (x) => x.itemNumber.toLowerCase() === row.itemNumber.toLowerCase(),
        )
        if (!c) unknown++
        const category =
          resolveCategory(row.category) ?? c?.category ?? ('Accessories' as ProductCategory)
        const season = resolveSeason(row.season) ?? c?.season ?? ('Summer' as Season)
        incoming.push({
          itemNumber: c?.itemNumber ?? row.itemNumber,
          styleName: row.styleName || c?.styleName || row.itemNumber,
          category,
          season,
          variant: row.variant || c?.variant,
          plannedUnits: row.units,
        })
      }
      if (incoming.length === 0) {
        onNote(`No valid rows found in ${file.name}.`)
        return
      }
      onPatch({ lines: mergeTplLines(template.lines, incoming) })
      onNote(
        `Imported ${incoming.length} rows into "${template.name}"` +
          (unknown ? `, ${unknown} unknown SKU${unknown === 1 ? '' : 's'}` : '') +
          (errors ? `, ${errors} skipped` : '') +
          '.',
      )
    } catch (e) {
      onNote(e instanceof Error ? e.message : 'Could not parse that file.')
    }
  }

  const otherTemplates = templates.filter((t) => t.id !== template.id)

  const totals = useMemo(() => {
    let u = 0
    let cost = 0
    let retail = 0
    for (const l of template.lines) {
      u += l.plannedUnits
      const c = catalogByItem.get(l.itemNumber)
      if (c) {
        cost += l.plannedUnits * c.unitCost
        retail += l.plannedUnits * c.retailPrice
      }
    }
    return { u, cost, retail }
  }, [template.lines, catalogByItem])

  function updateUnits(itemNumber: string, value: string) {
    const n = Math.max(0, Math.round(Number(value) || 0))
    onPatch({
      lines: template.lines.map((l) =>
        l.itemNumber === itemNumber ? { ...l, plannedUnits: n } : l,
      ),
    })
  }

  function removeLine(itemNumber: string) {
    onPatch({ lines: template.lines.filter((l) => l.itemNumber !== itemNumber) })
  }

  function addLine() {
    const item = catalog.find(
      (c) => c.itemNumber.toLowerCase() === addSku.trim().toLowerCase(),
    )
    if (!item) return
    const qty = Math.max(1, Math.round(Number(addUnits) || 1))
    const existing = template.lines.find((l) => l.itemNumber === item.itemNumber)
    if (existing) {
      updateUnits(item.itemNumber, String(existing.plannedUnits + qty))
    } else {
      const line: TemplateLine = {
        itemNumber: item.itemNumber,
        styleName: item.styleName,
        category: item.category,
        season: item.season,
        variant: item.variant,
        plannedUnits: qty,
      }
      onPatch({ lines: [...template.lines, line] })
    }
    setAddSku('')
  }

  const available = catalog.filter(
    (c) => !template.lines.some((l) => l.itemNumber === c.itemNumber),
  )

  return (
    <section className="tpl-editor card">
      <div className="tpl-editor__head">
        <div className="tpl-editor__fields">
          <div className="field">
            <label>Template name</label>
            <input
              className="input"
              value={template.name}
              onChange={(e) => onPatch({ name: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Description</label>
            <input
              className="input"
              placeholder="What this assortment is for…"
              value={template.description ?? ''}
              onChange={(e) => onPatch({ description: e.target.value })}
            />
          </div>
        </div>
        <div className="tpl-editor__actions">
          <button
            className="btn btn--ghost btn--sm"
            onClick={() => fileRef.current?.click()}
          >
            Import Excel / CSV
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) handleImport(f)
              e.target.value = ''
            }}
          />
          <button className="btn btn--ghost btn--sm" onClick={onDuplicate}>
            Duplicate
          </button>
          {confirmDelete ? (
            <>
              <button
                className="btn btn--sm reset-data__danger"
                onClick={() => {
                  setConfirmDelete(false)
                  onDelete()
                }}
              >
                Delete
              </button>
              <button
                className="btn btn--ghost btn--sm"
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              className="btn btn--ghost btn--sm icon-btn--danger"
              onClick={() => setConfirmDelete(true)}
            >
              Delete
            </button>
          )}
        </div>
      </div>

      {/* Copy into another template */}
      {otherTemplates.length > 0 && (
        <div className="tpl-copy">
          <span className="muted" style={{ fontSize: '0.82rem' }}>
            Copy these lines into
          </span>
          <select
            className="select input--inline"
            value={copyTarget}
            onChange={(e) => setCopyTarget(e.target.value)}
          >
            <option value="">Choose a template…</option>
            {otherTemplates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <button
            className="btn btn--ghost btn--sm"
            disabled={!copyTarget}
            onClick={() => {
              onCopyInto(copyTarget)
              setCopyTarget('')
            }}
          >
            Copy →
          </button>
          <span className="muted" style={{ fontSize: '0.76rem' }}>
            (merges, summing units on shared styles)
          </span>
        </div>
      )}

      {/* Lines */}
      <div className="table-wrap">
        <table className="table alloc-table">
          <thead>
            <tr>
              <th>Style</th>
              <th>Category</th>
              <th>Season</th>
              <th className="th-right">Unit cost</th>
              <th className="th-center">DC on-hand</th>
              <th className="th-center">Planned</th>
              <th aria-label="Remove"></th>
            </tr>
          </thead>
          <tbody>
            {template.lines.length === 0 ? (
              <tr>
                <td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 24 }}>
                  No styles yet — add some below.
                </td>
              </tr>
            ) : (
              template.lines.map((l) => {
                const c = catalogByItem.get(l.itemNumber)
                return (
                  <tr key={l.itemNumber}>
                    <td className="td-style">
                      <div>{l.styleName}</div>
                      <div className="alloc-sub muted numeric">
                        {l.itemNumber}
                        {l.variant ? ` · ${l.variant}` : ''}
                      </div>
                    </td>
                    <td>
                      <span className="cat-tag">
                        <span
                          className="cat-tag__dot"
                          style={{ background: CATEGORY_COLORS[l.category] }}
                        />
                        {l.category}
                      </span>
                    </td>
                    <td className="muted">{l.season}</td>
                    <td className="td-right numeric muted">
                      {c ? moneyCents(c.unitCost) : '—'}
                    </td>
                    <td className="td-center numeric muted">
                      {c ? units(c.dcOnHand) : '—'}
                    </td>
                    <td className="td-center">
                      <input
                        className="input input--inline alloc-units numeric"
                        type="number"
                        min={0}
                        value={l.plannedUnits}
                        onChange={(e) => updateUnits(l.itemNumber, e.target.value)}
                      />
                    </td>
                    <td className="td-center">
                      <button
                        className="icon-btn icon-btn--danger"
                        title="Remove style"
                        onClick={() => removeLine(l.itemNumber)}
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
          {template.lines.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={4} className="td-style">
                  Total — {template.lines.length} styles
                </td>
                <td></td>
                <td className="td-center numeric">
                  <strong>{units(totals.u)}</strong>
                </td>
                <td></td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <div className="tpl-editor__foot">
        <div className="alloc-add" style={{ flex: 1 }}>
          <div className="field" style={{ flex: 2 }}>
            <label>Add a style</label>
            <input
              className="input"
              list="tpl-catalog"
              placeholder="SKU or style name…"
              value={addSku}
              onChange={(e) => setAddSku(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addLine()}
            />
            <datalist id="tpl-catalog">
              {available.map((c) => (
                <option key={c.itemNumber} value={c.itemNumber}>
                  {c.styleName} · {c.season}
                </option>
              ))}
            </datalist>
          </div>
          <div className="field" style={{ width: 100 }}>
            <label>Units</label>
            <input
              className="input numeric"
              type="number"
              min={1}
              value={addUnits}
              onChange={(e) => setAddUnits(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addLine()}
            />
          </div>
          <button
            className="btn btn--ghost btn--sm"
            disabled={
              !catalog.some(
                (c) => c.itemNumber.toLowerCase() === addSku.trim().toLowerCase(),
              )
            }
            onClick={addLine}
          >
            + Add style
          </button>
        </div>
        <div className="tpl-editor__totals soft numeric">
          {money(totals.cost)} at cost · {money(totals.retail)} at retail
        </div>
      </div>
    </section>
  )
}
