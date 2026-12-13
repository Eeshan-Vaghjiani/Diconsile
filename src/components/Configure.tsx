import { ArrowRight, Coins, IdCard, LoaderCircle, Plus, SlidersHorizontal, X } from 'lucide-react'
import { sides, type Columns, type Dataset, type Mode, type Pair, type Side } from '../types'
import { ColumnSelect, Direction, Tip } from './Controls'
import { parseAmount } from '../core/money'

export interface Draft {
  mode: Mode
  tolerance: string
  custom: string
  extra: Pair<number>[]
}
export const initial: Draft = { mode: 'amount', tolerance: '0', custom: '', extra: [] }
export function getTolerance(draft: Draft) {
  const value = draft.tolerance === 'custom' ? draft.custom.trim().replace(',', '.') : draft.tolerance
  const parsed = parseAmount(value, '.')
  if (!/^(?:\d+|\d*\.\d{1,6})$/.test(value) || 'error' in parsed) {
    throw new Error('Enter a non-negative tolerance with up to six decimal places.')
  }
  return parsed.value
}

const modes = [
  ['amount', 'Amount only', Coins],
  ['identifier', 'Identifier + amount', IdCard],
  ['custom', 'Custom', SlidersHorizontal],
] as const

interface Props {
  files: Pair<Dataset | null>
  update: (side: Side, edits: Partial<Columns>) => void
  draft: Draft
  change: (d: Draft) => void
  main: Side
  direction: (m: Side) => void
  compare: () => void
  loading: boolean
  busy: boolean
}

export default function Configure({
  files,
  update,
  draft,
  change,
  main,
  direction,
  compare,
  loading,
  busy,
}: Props) {
  const { mode, tolerance, custom, extra } = draft
  return (
    <div className="glass config">
      <div className="options">
        <div className="setting">
          <div className="label">
            Matching mode{' '}
            <Tip text="Match by amount, add an identifier, or use a custom set of paired columns." />
          </div>
          <div role="group" className="segment modes" aria-label="Matching mode">
            {modes.map(([value, title, Icon]) => (
              <button
                key={value}
                aria-pressed={mode === value}
                onClick={() =>
                  value !== mode &&
                  change({
                    ...draft,
                    mode: value,
                    extra: value === 'custom' ? [[-1, -1]] : [],
                  })
                }
              >
                <Icon size={17} />
                {title}
              </button>
            ))}
          </div>
        </div>
        <div className="setting">
          <div className="label">
            Amount tolerance{' '}
            <Tip text="The largest allowed absolute difference between two amounts. Exact match requires equal values." />
          </div>
          <div className="tolerance">
            <select
              aria-label="Amount tolerance"
              value={tolerance}
              onChange={(e) => change({ ...draft, tolerance: e.target.value })}
            >
              <option value="0">Exact match</option>
              {['0.01', '0.05', '0.10', '1.00'].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
              <option value="custom">Custom</option>
            </select>
            {tolerance === 'custom' && (
              <input
                aria-label="Custom tolerance"
                inputMode="decimal"
                placeholder="0.00"
                value={custom}
                onChange={(e) => change({ ...draft, custom: e.target.value })}
              />
            )}
          </div>
        </div>
      </div>
      {files.some(Boolean) && (
        <div className="mapping">
          {sides.map((i) => {
            const file = files[i]
            return (
              <div className="column-pane" key={i}>
                <h3>File {i + 1} columns</h3>
                {file ? (
                  <>
                    <div className="fields">
                      <label>
                        Amount column
                        <ColumnSelect
                          label={`File ${i + 1} amount column`}
                          headers={file.headers}
                          value={file.amount}
                          change={(amount) =>
                            update(i, { amount, id: file.id === amount ? -1 : file.id })
                          }
                        />
                      </label>
                      <label>
                        Identifier{mode !== 'identifier' && <small> · Optional</small>}
                        <ColumnSelect
                          label={`File ${i + 1} identifier`}
                          headers={file.headers}
                          value={file.id}
                          placeholder={mode === 'identifier' ? 'Select column' : 'None'}
                          change={(id) => update(i, { id })}
                        />
                      </label>
                    </div>
                    <details>
                      <summary>More columns &amp; formats</summary>
                      <label>
                        Decimal separator
                        <select
                          value={file.decimal}
                          onChange={(e) => update(i, { decimal: e.target.value as Columns['decimal'] })}
                        >
                          <option value="auto">Auto · flag ambiguous values</option>
                          <option value=".">Period · 1,234.56</option>
                          <option value=",">Comma · 1.234,56</option>
                        </select>
                      </label>
                      <div className="label">Additional display columns</div>
                      <div className="checks">
                        {file.headers.map(
                          (h, c) =>
                            c !== file.amount &&
                            c !== file.id && (
                              <label key={c}>
                                <input
                                  type="checkbox"
                                  checked={file.display.includes(c)}
                                  onChange={(e) =>
                                    update(i, {
                                      display: e.target.checked
                                        ? [...file.display, c]
                                        : file.display.filter((v) => v !== c),
                                    })
                                  }
                                />
                                {h}
                              </label>
                            ),
                        )}
                      </div>
                    </details>
                  </>
                ) : (
                  <p>Import File {i + 1} to select its columns.</p>
                )}
              </div>
            )
          })}
        </div>
      )}
      {mode === 'custom' && (
        <div className="pairs">
          <p>Match on the amount, any selected identifier, and each column pair below.</p>
          {extra.map((pair, k) => (
            <div className="pair" key={k}>
              {sides.map((i) => (
                <ColumnSelect
                  key={i}
                  label={`File ${i + 1} key ${k + 1}`}
                  headers={files[i]?.headers ?? []}
                  value={pair[i]}
                  placeholder={`File ${i + 1} column`}
                  change={(value) => {
                    const copy: Pair<number> = [...pair]
                    copy[i] = value
                    change({ ...draft, extra: extra.map((p, j) => (j === k ? copy : p)) })
                  }}
                />
              ))}
              <button
                className="icon plain"
                aria-label="Remove pair"
                onClick={() => change({ ...draft, extra: extra.filter((_, j) => j !== k) })}
              >
                <X />
              </button>
            </div>
          ))}
          <button className="small" onClick={() => change({ ...draft, extra: [...extra, [-1, -1]] })}>
            <Plus size={15} />
            Add column pair
          </button>
        </div>
      )}
      <div className="bottom-row">
        <div className="main-setting">
          <div className="label">
            Main document{' '}
            <Tip text="The file you want to complete. You can swap the direction in results without matching again." />
          </div>
          <Direction main={main} change={direction} />
        </div>
        <button className="action reconcile" onClick={compare} disabled={loading || busy}>
          {busy ? (
            <>
              Reconciling
              <LoaderCircle className="spin" />
            </>
          ) : (
            <>
              Reconcile
              <ArrowRight size={19} />
            </>
          )}
        </button>
      </div>
    </div>
  )
}
