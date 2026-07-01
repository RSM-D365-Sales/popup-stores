/**
 * Spreadsheet ingest + template generation for the allocation workflow.
 *
 * The only capability with no direct analog in the Consignment app. Everything
 * runs **client-side** — the uploaded file never leaves the browser, consistent
 * with the static GitHub Pages hosting model.
 *
 * `.xlsx` is parsed with SheetJS (`xlsx`), loaded lazily so the CSV path (and
 * the rest of the app) works even if that dependency is unavailable. `.csv`
 * uses a tiny built-in parser.
 */

/** Header labels emitted in the downloadable template, in order. */
export const TEMPLATE_COLUMNS = [
  'Item Number',
  'Style',
  'Category',
  'Season',
  'Variant',
  'Unit Cost',
  'Retail Price',
  'Units',
] as const

/** One example row so users start from a known-good shape. */
const TEMPLATE_EXAMPLE = [
  'VD-3142',
  'Tiered Midi Dress',
  'Dresses',
  'Summer',
  'Optic White',
  '84',
  '285',
  '48',
]

/** A raw row parsed from the sheet, before reconciliation against the catalog. */
export interface ParsedAllocationRow {
  itemNumber: string
  styleName: string
  category?: string
  season?: string
  variant?: string
  unitCost?: number
  retailPrice?: number
  units: number
  /** Parse-level problem (missing SKU, non-numeric units, …). */
  rowError?: string
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/** Map a normalized header cell to a canonical field. */
const HEADER_MAP: Record<string, keyof ParsedAllocationRow> = {
  itemnumber: 'itemNumber',
  item: 'itemNumber',
  itemno: 'itemNumber',
  sku: 'itemNumber',
  style: 'styleName',
  stylename: 'styleName',
  name: 'styleName',
  description: 'styleName',
  category: 'category',
  cat: 'category',
  season: 'season',
  variant: 'variant',
  size: 'variant',
  color: 'variant',
  colour: 'variant',
  unitcost: 'unitCost',
  cost: 'unitCost',
  retailprice: 'retailPrice',
  retail: 'retailPrice',
  price: 'retailPrice',
  units: 'units',
  qty: 'units',
  quantity: 'units',
  plannedunits: 'units',
}

function toNumber(v: unknown): number | undefined {
  if (v === null || v === undefined || v === '') return undefined
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined
  const cleaned = String(v).replace(/[$,\s]/g, '')
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : undefined
}

/** Convert a header + data matrix into typed rows with light validation. */
function matrixToRows(matrix: unknown[][]): ParsedAllocationRow[] {
  const nonEmpty = matrix.filter(
    (r) => Array.isArray(r) && r.some((c) => c !== null && c !== undefined && String(c).trim() !== ''),
  )
  if (nonEmpty.length === 0) return []

  const header = nonEmpty[0].map((c) => norm(String(c ?? '')))
  const colField: (keyof ParsedAllocationRow | undefined)[] = header.map(
    (h) => HEADER_MAP[h],
  )
  if (!colField.includes('itemNumber')) {
    throw new Error(
      'No recognizable header row. Expected columns like "Item Number", "Style", "Units". Download the template for the exact shape.',
    )
  }

  const rows: ParsedAllocationRow[] = []
  for (let i = 1; i < nonEmpty.length; i++) {
    const cells = nonEmpty[i]
    const row: ParsedAllocationRow = { itemNumber: '', styleName: '', units: 0 }
    for (let c = 0; c < colField.length; c++) {
      const field = colField[c]
      if (!field) continue
      const raw = cells[c]
      switch (field) {
        case 'itemNumber':
          row.itemNumber = String(raw ?? '').trim()
          break
        case 'styleName':
          row.styleName = String(raw ?? '').trim()
          break
        case 'category':
          row.category = String(raw ?? '').trim() || undefined
          break
        case 'season':
          row.season = String(raw ?? '').trim() || undefined
          break
        case 'variant':
          row.variant = String(raw ?? '').trim() || undefined
          break
        case 'unitCost':
          row.unitCost = toNumber(raw)
          break
        case 'retailPrice':
          row.retailPrice = toNumber(raw)
          break
        case 'units': {
          const n = toNumber(raw)
          if (n === undefined) row.rowError = 'Units is missing or not a number'
          row.units = n ?? 0
          break
        }
      }
    }
    if (!row.itemNumber) row.rowError = row.rowError ?? 'Missing Item Number'
    rows.push(row)
  }
  return rows
}

// ── CSV ──────────────────────────────────────────────────────────────────────

/** Minimal RFC-4180-ish CSV parser (handles quoted fields + embedded commas). */
function parseCsv(text: string): unknown[][] {
  const rows: string[][] = []
  let field = ''
  let row: string[] = []
  let inQuotes = false
  const pushField = () => {
    row.push(field)
    field = ''
  }
  const pushRow = () => {
    pushField()
    rows.push(row)
    row = []
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      pushField()
    } else if (ch === '\n') {
      pushRow()
    } else if (ch === '\r') {
      // handled by the \n branch; ignore
    } else {
      field += ch
    }
  }
  // Flush the trailing field/row if the file didn't end with a newline.
  if (field.length > 0 || row.length > 0) pushRow()
  return rows
}

function toCsv(matrix: string[][]): string {
  return matrix
    .map((r) =>
      r
        .map((c) => {
          const s = String(c ?? '')
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
        })
        .join(','),
    )
    .join('\r\n')
}

// ── Public API ────────────────────────────────────────────────────────────────

/** Parse an uploaded .xlsx or .csv file into raw allocation rows. */
export async function parseSpreadsheet(file: File): Promise<ParsedAllocationRow[]> {
  const isCsv =
    /\.csv$/i.test(file.name) || file.type === 'text/csv' || file.type === 'application/vnd.ms-excel'

  if (isCsv) {
    const text = await file.text()
    return matrixToRows(parseCsv(text))
  }

  // .xlsx (and .xls) via SheetJS, loaded on demand.
  let XLSX: typeof import('xlsx')
  try {
    XLSX = await import('xlsx')
  } catch {
    throw new Error(
      'The .xlsx parser (SheetJS) is not available in this build. Save the file as .csv and upload that instead.',
    )
  }
  const data = await file.arrayBuffer()
  const wb = XLSX.read(data, { type: 'array' })
  const ws = wb.Sheets[wb.SheetNames[0]]
  if (!ws) throw new Error('The workbook has no sheets.')
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    blankrows: false,
    raw: true,
  })
  return matrixToRows(matrix)
}

/** Trigger a browser download of a blank allocation template. */
export async function downloadTemplate(format: 'xlsx' | 'csv'): Promise<void> {
  const aoa: string[][] = [[...TEMPLATE_COLUMNS], TEMPLATE_EXAMPLE]

  if (format === 'csv') {
    triggerDownload(
      new Blob([toCsv(aoa)], { type: 'text/csv;charset=utf-8' }),
      'vince-popup-allocation-template.csv',
    )
    return
  }

  let XLSX: typeof import('xlsx')
  try {
    XLSX = await import('xlsx')
  } catch {
    // Gracefully fall back to CSV if SheetJS isn't present.
    triggerDownload(
      new Blob([toCsv(aoa)], { type: 'text/csv;charset=utf-8' }),
      'vince-popup-allocation-template.csv',
    )
    return
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  ws['!cols'] = TEMPLATE_COLUMNS.map((c) => ({ wch: Math.max(12, c.length + 2) }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Allocation')
  XLSX.writeFile(wb, 'vince-popup-allocation-template.xlsx')
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
