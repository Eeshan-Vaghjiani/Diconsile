import { useMemo, useState } from 'react'
import { ArrowRight, Download, FileSpreadsheet, LoaderCircle, Settings2 } from 'lucide-react'
import { defaultMapping } from '../core/columns'
import { moneyText } from '../core/money'
import { resultTable, summary } from '../core/results'
import { downloads, type Download as Kind } from '../core/export'
import { run, download } from '../tasks'
import {
  other,
  sides,
  type Choice,
  type Input,
  type Pair,
  type Report,
  type Side,
  type Tab,
} from '../types'
import { ColumnSelect, Direction, Menu } from './Controls'
import Grid from './Grid'

const titles: Record<Tab, string> = {
  overview: 'Overview',
  matched: 'Matched',
  missing: 'Missing from Main',
  only: 'Only in Main',
  difference: 'Amount Discrepancies',
  duplicates: 'Duplicates',
  combined: 'Combined Records',
  invalid: 'Invalid rows',
}

interface Props {
  input: Input
  result: Report
  main: Side
  change: (i: Side) => void
  signal: AbortSignal
}

export default function Results({ input, result, main, change, signal }: Props) {
  const [tab, setTab] = useState<Tab>('overview')
  const [decisions, decide] = useState<Record<number, Choice>>({})
  const [mappings, setMappings] = useState<Pair<number[]>>(() => [
    defaultMapping(input, 0),
    defaultMapping(input, 1),
  ])
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const secondary = other(main)
  const session = useMemo(
    () => ({ input, result, main, mapping: mappings[main], decisions }),
    [input, result, main, mappings, decisions],
  )
  const { counts, pending, percent, confirmed, net } = useMemo(() => summary(session), [session])
  const table = useMemo(() => resultTable(session, tab), [session, tab])
  const target = input.files[main]
  const unmapped = session.mapping.filter((c) => c < 0).length
  const caption = [
    ['matched', confirmed, 'Already reconciled'],
    ['missing', counts.missing, `To add to File ${main + 1}`],
    ['only', counts.only, `Only in File ${main + 1}`],
    ['difference', counts.difference, 'Discrepancies'],
    ['duplicates', counts.duplicates, 'Duplicate entries'],
  ] as const
  async function save(kind: Kind) {
    setExporting(true)
    setError('')
    try {
      const bytes = await run({ type: 'export', session, kind }, signal)
      download(
        `Diconsile-${downloads[kind]}.xlsx`,
        bytes,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export failed. Try a smaller file.')
    } finally {
      setExporting(false)
    }
  }
  return (
    <section id="results" tabIndex={-1} aria-label="Reconciliation results">
      <div className="section-title result-title">
        <h2>
          <span className="number">3</span>Results
        </h2>
        <Direction main={main} change={change} />
        <div className="export">
          {exporting ? (
            <button disabled>
              <LoaderCircle className="spin" />
              Exporting…
            </button>
          ) : (
            <Menu
              title="Export workbook"
              label={
                <>
                  <Download size={17} />
                  Export
                </>
              }
            >
              {(Object.keys(downloads) as Kind[]).map((kind) => (
                <button key={kind} disabled={kind === 'updated' && !!pending} onClick={() => save(kind)}>
                  <FileSpreadsheet size={17} />
                  {downloads[kind]}
                </button>
              ))}
              {pending > 0 && <small>Review all pairs to update the main file.</small>}
              <small>
                Updated main exports selected sheet values only. Invalid secondary rows are excluded.
              </small>
            </Menu>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="glass dashboard" aria-live="polite">
        <div className="metrics">
          <div className="rate">
            <b>{percent}%</b>
            <span>Reconciled</span>
          </div>
          {caption.map(([key, n, label]) => (
            <button key={key} className={`plain metric ${key}`} onClick={() => setTab(key)}>
              <b>{n}</b>
              <span>{label}</span>
            </button>
          ))}
        </div>
        <div className="balances">
          {sides.map((i) => (
            <div key={i} title={`${input.files[i].filename} · ${input.files[i].name}`}>
              <span>
                File {i + 1} · {input.files[i].rows.length.toLocaleString()} records
              </span>
              <b>{moneyText(result.totals[i])}</b>
            </div>
          ))}
          <div>
            <span>
              Net · File {main + 1} − File {secondary + 1}
            </span>
            <b>
              {result.currency} {moneyText(net)}
            </b>
          </div>
        </div>
      </div>
      <div className="notices">
        <button className="plain" onClick={() => setTab('missing')}>
          {counts.missing} {counts.missing === 1 ? 'record' : 'records'} missing from your main file{' '}
          <ArrowRight size={15} />
        </button>
        {!!pending && (
          <button
            className="plain"
            onClick={() => setTab(counts.difference ? 'difference' : 'duplicates')}
          >
            {pending} to review · both rows retained
          </button>
        )}
        {!!counts.invalid && (
          <button className="plain invalid" onClick={() => setTab('invalid')}>
            {counts.invalid} invalid · check rows
          </button>
        )}
        {!!unmapped && (
          <button className="plain" onClick={() => setTab('combined')}>
            {unmapped} unmapped {unmapped === 1 ? 'column' : 'columns'}
          </button>
        )}
      </div>
      <div className="glass data-panel">
        <nav className="tabs" aria-label="Result views">
          {(Object.keys(titles) as Tab[])
            .filter((k) => k !== 'invalid' || counts.invalid)
            .map((k) => (
              <button key={k} className="plain" aria-pressed={tab === k} onClick={() => setTab(k)}>
                {titles[k]}
                {k !== 'overview' && <span>{counts[k]}</span>}
              </button>
            ))}
        </nav>
        {tab === 'combined' && (
          <details className="map-union" open={!!unmapped}>
            <summary>
              <Settings2 size={16} />
              Map File {secondary + 1} into File {main + 1}
            </summary>
            <p>
              Choose which values to bring into each main column. Unmapped fields will be blank for added
              rows.
            </p>
            <div className="fields">
              {target.headers.map((h, i) => (
                <label key={i}>
                  {h}
                  <ColumnSelect
                    label={`Map ${h}`}
                    value={session.mapping[i]}
                    headers={input.files[secondary].headers}
                    disabled={i === target.amount}
                    placeholder="Leave blank"
                    change={(c) => {
                      const copy: Pair<number[]> = [...mappings]
                      copy[main] = session.mapping.with(i, c)
                      setMappings(copy)
                    }}
                  />
                </label>
              ))}
            </div>
          </details>
        )}
        {tab === 'invalid' && (
          <p className="warning">
            These rows were not matched. Check the Review column, decimal separator and source files.
            Invalid amounts are excluded from totals.
          </p>
        )}
        {(tab === 'difference' || tab === 'duplicates') && (
          <p className="review-text">
            Use the Review column to choose which candidate to retain. Repeated rows without a partner
            are preserved.
          </p>
        )}
        <Grid
          key={`${tab}-${main}`}
          title={titles[tab]}
          table={table}
          combined={tab === 'combined'}
          session={session}
          decide={(id, choice) => {
            const next = { ...decisions }
            if (choice) next[id] = choice
            else delete next[id]
            decide(next)
          }}
        />
      </div>
    </section>
  )
}
