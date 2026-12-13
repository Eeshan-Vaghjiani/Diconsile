import { useRef, useState } from 'react'
import { ArrowUpFromLine, Check, FileSpreadsheet, LoaderCircle, RefreshCw, X } from 'lucide-react'
import { letter, selectSheet } from '../core/columns'
import { moneyText, parseAmount } from '../core/money'
import type { Dataset, Side, Source } from '../types'

interface Props {
  side: Side
  source: Source | null
  data: Dataset | null
  highlight: number[]
  busy: boolean
  load: (file: File) => void
  change: (source: Source | null) => void
}

export default function Import({ side, source, data, highlight, busy, load, change }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const name = `Excel File ${side + 1}`
  const book = source?.book
  function choose() {
    input.current?.click()
  }
  return (
    <section
      aria-label={name}
      className={`glass upload ${over ? 'over' : ''} ${source ? 'loaded' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        if (!busy) setOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        if (!busy && e.dataTransfer.files[0]) load(e.dataTransfer.files[0])
      }}
    >
      <input
        hidden
        type="file"
        ref={input}
        aria-label={`Upload ${name}`}
        accept=".xlsx,.xls,.csv"
        onChange={(e) => {
          if (e.target.files?.[0]) load(e.target.files[0])
          e.target.value = ''
        }}
      />
      {busy ? (
        <div className="drop" role="status">
          <LoaderCircle className="spin" />
          Reading file…
        </div>
      ) : source && book && data ? (
        <>
          <div className="file-title">
            <div className="file-icon">
              <FileSpreadsheet />
            </div>
            <div className="file-info">
              <h3 title={book.name}>{book.name}</h3>
              <small>
                File {side + 1} ·{' '}
                {book.size < 1024 ? `${book.size} B` : `${(book.size / 1024).toFixed(1)} KB`} ·{' '}
                {data.rows.length.toLocaleString()} rows · {data.headers.length} columns
              </small>
            </div>
            <button
              className="icon plain"
              aria-label={`Replace ${name}`}
              title="Replace file"
              onClick={choose}
            >
              <RefreshCw />
            </button>
            <button
              className="icon plain"
              aria-label={`Remove ${name}`}
              title="Remove file"
              onClick={() => change(null)}
            >
              <X />
            </button>
          </div>
          <div className="sheet-options">
            <label>
              Worksheet
              <select value={source.sheet} onChange={(e) => change(selectSheet(book, +e.target.value))}>
                {book.sheets.map((s, i) => (
                  <option key={i} value={i}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Header row
              <input
                type="number"
                min={0}
                max={book.sheets[source.sheet].rows.at(-1)?.n ?? 0}
                title="Enter 0 for no headers"
                value={source.header}
                onChange={(e) => {
                  const value = Math.trunc(+e.target.value)
                  if (value >= 0 && value <= +e.target.max)
                    change(selectSheet(book, source.sheet, value))
                }}
              />
            </label>
          </div>
          {data.headers.length > 0 && (
            <div className="scroll preview" role="region" tabIndex={0} aria-label={`Preview ${name}`}>
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    {data.headers.map((h, i) => (
                      <th key={i} title={h} className={highlight.includes(i) ? 'highlight' : ''}>
                        <span>{letter(i)}</span> {h} {highlight.includes(i) && <Check size={12} />}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.slice(0, 10).map((r) => (
                    <tr key={r.n}>
                      <td>{r.n}</td>
                      {data.headers.map((_, i) => {
                        const value = r.cells[i]
                        const amount =
                          i === data.amount && typeof value === 'number' ? parseAmount(value) : null
                        return (
                          <td
                            key={i}
                            title={String(value ?? '')}
                            className={`${highlight.includes(i) ? 'highlight' : ''} ${i === data.amount ? 'numeric' : ''}`}
                          >
                            {amount && 'value' in amount ? moneyText(amount.value) : String(value ?? '')}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!data.rows.length && (
            <p className="warning">No data rows. Check the worksheet and header row.</p>
          )}
        </>
      ) : (
        <div className="drop" onClick={choose}>
          <img
            src={`${import.meta.env.BASE_URL}spreadsheet.svg`}
            width="106"
            height="90"
            draggable="false"
            alt=""
          />
          <h3>{name}</h3>
          <p>Drag and drop an XLSX, XLS or CSV file</p>
          <button
            className="browse"
            onClick={(e) => {
              e.stopPropagation()
              choose()
            }}
          >
            <ArrowUpFromLine size={16} />
            Browse files
          </button>
        </div>
      )}
    </section>
  )
}
