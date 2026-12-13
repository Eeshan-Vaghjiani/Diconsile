import { useDeferredValue, useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileDown,
  ListFilter,
  Search,
} from 'lucide-react'
import { needsChoice, totals } from '../core/results'
import { delimited, display } from '../core/text'
import { download } from '../tasks'
import type { Choice, Session, Table, TableRow, Value } from '../types'

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
function compare(a: Value, b: Value) {
  if (typeof a === 'bigint' && typeof b === 'bigint') return a === b ? 0 : a > b ? 1 : -1
  return collator.compare(String(a ?? ''), String(b ?? ''))
}

interface Props {
  table: Table
  session: Session
  decide: (id: number, choice: Choice | '') => void
  title: string
  combined: boolean
}

export default function Grid({ table, session, decide, title, combined }: Props) {
  const [search, setSearch] = useState('')
  const query = useDeferredValue(search.trim().toLowerCase())
  const [sort, setSort] = useState({ by: -1, direction: 1 })
  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(0)
  const [limit, setLimit] = useState(10)
  const [feedback, setFeedback] = useState('')
  const status = combined ? table.headers.length - 2 : 0
  const statuses = useMemo(
    () => [...new Set(table.rows.map((r) => String(r.cells[status])))],
    [table, status],
  )
  const rows = useMemo(() => {
    const found = table.rows.filter(({ cells, entry }) => {
      if (filter === 'pending') {
        if (!needsChoice(entry) || session.decisions[entry.index]) return false
      } else if (filter && cells[status] !== filter) return false
      return (
        !query ||
        cells.some(
          (v) =>
            display(v).toLowerCase().includes(query) ||
            (typeof v === 'bigint' && display(v).replaceAll(',', '').includes(query)),
        )
      )
    })
    if (sort.by !== -1)
      found.sort((a, b) => sort.direction * compare(a.cells[sort.by], b.cells[sort.by]))
    return found
  }, [table, sort, filter, query, status, session.decisions])
  const sums = useMemo(() => totals({ ...table, rows }), [rows, table])
  const review = table.headers.length - 1
  const pageCount = Math.max(1, Math.ceil(rows.length / limit))
  const current = Math.min(page, pageCount - 1)
  const start = current * limit
  const visible = rows.slice(start, start + limit)
  const copy = async (selection: TableRow[]) => {
    try {
      await navigator.clipboard.writeText(delimited({ ...table, rows: selection }, '\t'))
      setFeedback('Copied')
    } catch {
      setFeedback('Clipboard unavailable. Download CSV instead.')
    }
    setTimeout(() => setFeedback(''), 2500)
  }
  return (
    <>
      <div className="tools">
        <div className="search">
          <Search size={17} />
          <input
            type="search"
            aria-label="Search records"
            placeholder="Search records"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(0)
            }}
          />
        </div>
        <div className="filter">
          <ListFilter size={17} />
          <select
            aria-label="Filter records"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value)
              setPage(0)
            }}
          >
            <option value="">All statuses</option>
            <option value="pending">Needs review</option>
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="spacer" />
        <span role="status" className="feedback">
          {feedback}
        </span>
        <button
          className="small"
          onClick={() => copy(rows)}
          disabled={!rows.length}
          title="Copy filtered rows"
        >
          <Copy size={16} /> Copy
        </button>
        <button
          className="small"
          onClick={() =>
            download(
              `Diconsile-${title}.csv`,
              '\uFEFF' + delimited({ ...table, rows }),
              'text/csv;charset=utf-8',
            )
          }
          disabled={!rows.length}
        >
          <FileDown size={16} /> CSV
        </button>
      </div>
      <div className="scroll records" tabIndex={0} role="region" aria-label={`${title} records`}>
        <table>
          <thead>
            <tr>
              {table.headers.map((h, i) => {
                const Icon = sort.by !== i ? ArrowUpDown : sort.direction === 1 ? ArrowUp : ArrowDown
                return (
                  <th
                    key={i}
                    className={sums.has(i) ? 'numeric' : ''}
                    aria-sort={
                      sort.by !== i ? 'none' : sort.direction === 1 ? 'ascending' : 'descending'
                    }
                  >
                    <button
                      className="plain"
                      onClick={() => {
                        setSort({ by: i, direction: sort.by === i ? -sort.direction : 1 })
                        setPage(0)
                      }}
                    >
                      {h}
                      <Icon size={13} />
                    </button>
                  </th>
                )
              })}
              <th>Copy</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r, j) => {
              const { cells, entry } = r
              const choice = session.decisions[entry.index]
              return (
                <tr key={`${entry.index}-${j}`}>
                  {cells.map((v, i) => (
                    <td key={i} className={sums.has(i) ? 'numeric' : ''}>
                      {i === status ? (
                        <span
                          className={`status ${entry.ambiguous && entry.status === 'matched' ? '' : entry.status}`}
                        >
                          {v === 'Matched' && <Check size={13} />}
                          {display(v)}
                        </span>
                      ) : i === review && needsChoice(entry) ? (
                        <select
                          className="decision"
                          aria-label={`Review File 1 row ${entry.records[0]?.row.n} and File 2 row ${entry.records[1]?.row.n}`}
                          value={choice ?? ''}
                          onChange={(e) => decide(entry.index, e.target.value as Choice | '')}
                        >
                          <option value="">Review pair…</option>
                          <option value="first">Keep File 1</option>
                          <option value="second">Keep File 2</option>
                          <option value="both">Keep both</option>
                        </select>
                      ) : (
                        <span className="cell" title={display(v)}>
                          {v == null || v === '' ? '—' : display(v)}
                        </span>
                      )}
                    </td>
                  ))}
                  <td>
                    <button
                      className="icon plain"
                      aria-label={`Copy record ${start + j + 1}`}
                      onClick={() => copy([r])}
                    >
                      <Copy size={15} />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
          {!!rows.length && (
            <tfoot>
              <tr>
                {table.headers.map((_, i) => (
                  <td key={i} className={sums.has(i) ? 'numeric' : ''}>
                    {sums.has(i) ? display(sums.get(i)!) : i === status ? 'Total' : ''}
                  </td>
                ))}
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {!rows.length && (
        <p className="empty">
          {table.rows.length ? 'No records match these filters.' : 'No records in this view.'}
        </p>
      )}
      <div className="pagination">
        <span>
          {rows.length
            ? `${start + 1}–${start + visible.length} of ${rows.length.toLocaleString()}`
            : '0 records'}
        </span>
        <select
          aria-label="Rows per page"
          value={limit}
          onChange={(e) => {
            setLimit(+e.target.value)
            setPage(0)
          }}
        >
          {[10, 25, 50, 100].map((n) => (
            <option value={n} key={n}>
              {n} / page
            </option>
          ))}
        </select>
        <button
          className="icon"
          aria-label="Previous page"
          disabled={!current}
          onClick={() => setPage(current - 1)}
        >
          <ChevronLeft />
        </button>
        {current + 1} / {pageCount}
        <button
          className="icon"
          aria-label="Next page"
          disabled={current + 1 === pageCount}
          onClick={() => setPage(current + 1)}
        >
          <ChevronRight />
        </button>
      </div>
    </>
  )
}
