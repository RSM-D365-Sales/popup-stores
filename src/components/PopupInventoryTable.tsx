import { useMemo, useState } from 'react'
import type { PopupInventoryLine } from '../models/types'
import { lineAllocated } from '../lib/aggregations'
import { money, units, percent } from '../lib/format'
import { CATEGORY_COLORS } from './charts/StackedBar'

type SortKey = 'style' | 'category' | 'allocated' | 'sold' | 'onhand' | 'sellthrough'

interface Props {
  lines: PopupInventoryLine[]
}

export function PopupInventoryTable({ lines }: Props) {
  const [sort, setSort] = useState<SortKey>('sold')
  const [dir, setDir] = useState<1 | -1>(-1)
  const hasReturns = useMemo(() => lines.some((l) => l.unitsReturned > 0), [lines])

  const sorted = useMemo(() => {
    const st = (l: PopupInventoryLine) => {
      const alloc = lineAllocated(l)
      return alloc > 0 ? l.unitsSold / alloc : 0
    }
    const arr = [...lines]
    arr.sort((a, b) => {
      let cmp = 0
      switch (sort) {
        case 'style':
          cmp = a.styleName.localeCompare(b.styleName)
          break
        case 'category':
          cmp = a.category.localeCompare(b.category)
          break
        case 'allocated':
          cmp = lineAllocated(a) - lineAllocated(b)
          break
        case 'sold':
          cmp = a.unitsSold - b.unitsSold
          break
        case 'onhand':
          cmp = a.unitsOnHand - b.unitsOnHand
          break
        case 'sellthrough':
          cmp = st(a) - st(b)
          break
      }
      return cmp * dir
    })
    return arr
  }, [lines, sort, dir])

  function toggleSort(key: SortKey) {
    if (key === sort) setDir((d) => (d === 1 ? -1 : 1))
    else {
      setSort(key)
      setDir(key === 'style' || key === 'category' ? 1 : -1)
    }
  }

  const indicator = (key: SortKey) => (sort === key ? (dir === 1 ? ' ↑' : ' ↓') : '')

  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th onClick={() => toggleSort('style')} className="th-sort">
              Style{indicator('style')}
            </th>
            <th onClick={() => toggleSort('category')} className="th-sort">
              Category{indicator('category')}
            </th>
            <th>Season</th>
            <th onClick={() => toggleSort('allocated')} className="th-sort th-right">
              Allocated{indicator('allocated')}
            </th>
            <th onClick={() => toggleSort('sold')} className="th-sort th-right">
              Sold{indicator('sold')}
            </th>
            {hasReturns && <th className="th-right">Returned</th>}
            <th onClick={() => toggleSort('onhand')} className="th-sort th-right">
              On-hand{indicator('onhand')}
            </th>
            <th onClick={() => toggleSort('sellthrough')} className="th-sort th-right">
              Sell-through{indicator('sellthrough')}
            </th>
            <th className="th-right">On-hand value</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((l) => {
            const alloc = lineAllocated(l)
            const st = alloc > 0 ? l.unitsSold / alloc : 0
            return (
              <tr key={l.id}>
                <td className="td-style">
                  {l.styleName}
                  <span className="alloc-sub muted numeric"> · {l.itemNumber}</span>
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
                <td className="td-right numeric muted">{units(alloc)}</td>
                <td className="td-right numeric">{units(l.unitsSold)}</td>
                {hasReturns && (
                  <td className="td-right numeric muted">
                    {l.unitsReturned > 0 ? units(l.unitsReturned) : '—'}
                  </td>
                )}
                <td className="td-right numeric">{units(l.unitsOnHand)}</td>
                <td className="td-right numeric">
                  <span className="sellthrough">
                    <span className="sellthrough__bar">
                      <span
                        className="sellthrough__fill"
                        style={{ width: `${Math.min(100, st * 100)}%` }}
                      />
                    </span>
                    {percent(st)}
                  </span>
                </td>
                <td className="td-right numeric muted">
                  {money(l.unitsOnHand * l.retailPrice)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
