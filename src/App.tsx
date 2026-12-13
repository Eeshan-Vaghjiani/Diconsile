import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown,
  CircleHelp,
  FlaskConical,
  LockKeyhole,
  Moon,
  RotateCcw,
  Sun,
  X,
} from 'lucide-react'
import { dataFor, selectSheet } from './core/columns'
import { run } from './tasks'
import { sides, type Dataset, type Input, type Pair, type Report, type Side, type Source } from './types'
import { Dialog, Help, Menu, sampleName, samplePath, SampleLinks } from './components/Controls'
import Configure, { getTolerance, initial } from './components/Configure'
import Import from './components/Import'
import Results from './components/Results'

function preferredTheme() {
  try {
    const saved = localStorage.getItem('appearance')
    if (saved) return saved === 'dark'
  } catch {
    /* Storage may be disabled. */
  }
  return matchMedia('(prefers-color-scheme: dark)').matches
}

export default function App() {
  const [dark, setDark] = useState(preferredTheme)
  const [generation, reset] = useState(0)
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [dark])
  return (
    <Workspace
      key={generation}
      reset={() => reset(generation + 1)}
      dark={dark}
      toggle={() => {
        setDark(!dark)
        try {
          localStorage.setItem('appearance', dark ? 'light' : 'dark')
        } catch {
          /* Use in-memory preference. */
        }
      }}
    />
  )
}

function Workspace({ reset, dark, toggle }: { reset: () => void; dark: boolean; toggle: () => void }) {
  const [controller] = useState(() => new AbortController())
  useEffect(() => () => controller.abort(), [controller])
  const [sources, setSources] = useState<Pair<Source | null>>([null, null])
  const files = useMemo(() => sources.map((s) => s && dataFor(s)) as Pair<Dataset | null>, [sources])
  const [loading, setLoading] = useState([false, false])
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState<'help' | 'reset' | 'sample' | null>(null)
  const [draft, setDraft] = useState(initial)
  const [main, setMain] = useState<Side>(0)
  const [report, setReport] = useState<{ input: Input; result: Report } | null>(null)
  const [error, setError] = useState('')
  const [imports, showImports] = useState(true)
  const [config, showConfig] = useState(true)
  const errorRef = useRef<HTMLDivElement>(null)
  const processing = loading.some(Boolean)
  const active = sources.some(Boolean) || processing
  const themeLabel = `Switch to ${dark ? 'light' : 'dark'} mode`

  function fail(reason: unknown) {
    setError(reason instanceof Error ? reason.message : String(reason))
    requestAnimationFrame(() => errorRef.current?.focus())
  }
  function invalidate() {
    setReport(null)
    showConfig(true)
    setError('')
  }
  function replace(i: Side, source: Source | null) {
    invalidate()
    setDraft((d) => ({ ...d, extra: d.mode === 'custom' ? [[-1, -1]] : [] }))
    setSources((prev) => (i === 0 ? [source, prev[1]] : [prev[0], source]))
  }
  async function read(file: File) {
    const book = await run({ type: 'parse', file }, controller.signal)
    return selectSheet(
      book,
      Math.max(
        0,
        book.sheets.findIndex((sheet) => sheet.rows.length > 0),
      ),
    )
  }
  async function load(i: Side, file: File) {
    setLoading((l) => l.map((v, k) => i === k || v))
    setError('')
    try {
      replace(i, await read(file))
    } catch (e) {
      fail(`File ${i + 1}: ${e instanceof Error ? e.message : 'Unable to read file.'}`)
    } finally {
      setLoading((l) => l.map((v, k) => i !== k && v))
    }
  }
  async function sample() {
    setModal(null)
    setLoading([true, true])
    showImports(true)
    try {
      const pair = await Promise.all(
        sides.map(async (i) => {
          const response = await fetch(samplePath(i), { signal: controller.signal })
          if (!response.ok) throw new Error('Unable to load the examples. Try again.')
          return read(new File([await response.blob()], sampleName(i)))
        }),
      )
      invalidate()
      setSources([pair[0], pair[1]])
      setDraft({ ...initial, mode: 'identifier' })
      setMain(0)
    } catch (e) {
      fail(e)
    } finally {
      setLoading([false, false])
    }
  }
  async function compare() {
    const [a, b] = files
    if (!a || !b) {
      showImports(true)
      return fail('Import both files or use the sample data to start reconciling.')
    }
    setBusy(true)
    setError('')
    try {
      if (draft.mode === 'custom') {
        if (!draft.extra.length || draft.extra.some((p) => p.includes(-1)))
          throw new Error('Select both columns for each custom pair.')
        if (a.id < 0 !== b.id < 0)
          throw new Error('Choose an identifier in both files, or set both to None.')
      }
      const input: Input = {
        files: [a, b],
        mode: draft.mode,
        extra: draft.extra,
        tolerance: getTolerance(draft),
      }
      const result = await run({ type: 'compare', input }, controller.signal)
      setReport({ input, result })
      showImports(false)
      showConfig(false)
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>('#results')?.focus({ preventScroll: true })
        window.scrollTo(0, 0)
      })
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }
  const close = () => setModal(null)
  return (
    <>
      <header>
        <div className="header-inner">
          <h1>
            <img src={`${import.meta.env.BASE_URL}diconsile.svg`} width={37} height={37} alt="" />
            Diconsile
          </h1>
          <nav aria-label="Session controls">
            <button
              className="plain reset"
              aria-label="Reset session"
              title="Reset session"
              onClick={() => (active ? setModal('reset') : reset())}
            >
              <RotateCcw size={17} />
              <span>Reset session</span>
            </button>
            <span className="divider" />
            <button className="icon plain" aria-label={themeLabel} title={themeLabel} onClick={toggle}>
              {dark ? <Sun /> : <Moon />}
            </button>
            <button
              className="icon plain"
              aria-label="Help"
              title="Help"
              onClick={() => setModal('help')}
            >
              <CircleHelp />
            </button>
          </nav>
        </div>
      </header>
      <main className={report ? 'has-results' : ''}>
        {error && (
          <div className="error" role="alert" tabIndex={-1} ref={errorRef}>
            {error}
            <button className="icon plain" aria-label="Dismiss" onClick={() => setError('')}>
              <X />
            </button>
          </div>
        )}
        <div className="steps" inert={busy}>
          <div className="step">
            <div className="section-title">
              <h2>
                <button
                  className="plain step-button"
                  aria-expanded={imports}
                  onClick={() => showImports(!imports)}
                >
                  <span className="number">1</span>Import files
                  <ChevronDown className="collapse" />
                </button>
              </h2>
              {imports && (
                <div className="sample">
                  <button disabled={processing} onClick={() => (active ? setModal('sample') : sample())}>
                    <FlaskConical size={16} />
                    Use sample data
                  </button>
                  <Menu title="Download sample files" label={null}>
                    <SampleLinks />
                  </Menu>
                </div>
              )}
            </div>
            {imports && (
              <div className="uploads">
                {sides.map((i) => (
                  <Import
                    key={i}
                    side={i}
                    source={sources[i]}
                    data={files[i]}
                    busy={loading[i]}
                    load={(file) => load(i, file)}
                    change={(file) => replace(i, file)}
                    highlight={[
                      files[i]?.amount ?? -1,
                      files[i]?.id ?? -1,
                      ...draft.extra.map((p) => p[i]),
                      ...(files[i]?.display ?? []),
                    ]}
                  />
                ))}
              </div>
            )}
          </div>
          <div className="step">
            <div className="section-title">
              <h2>
                <button
                  className="plain step-button"
                  aria-expanded={config}
                  onClick={() => showConfig(!config)}
                >
                  <span className="number">2</span>Configure matching
                  <ChevronDown className="collapse" />
                </button>
              </h2>
            </div>
            {config && (
              <Configure
                files={files}
                draft={draft}
                main={main}
                busy={busy}
                loading={processing}
                update={(i, edits) => {
                  invalidate()
                  setSources((prev) => {
                    const copy: Pair<Source | null> = [...prev]
                    copy[i] = { ...prev[i]!, ...edits }
                    return copy
                  })
                }}
                change={(d) => {
                  invalidate()
                  setDraft(d)
                }}
                direction={setMain}
                compare={compare}
              />
            )}
          </div>
        </div>
        {report && <Results {...report} main={main} change={setMain} signal={controller.signal} />}
        <footer>
          <LockKeyhole size={15} />
          <span>Your files are processed locally on your device. Nothing is uploaded or stored.</span>
        </footer>
      </main>
      {modal === 'help' && (
        <Dialog title="Using Diconsile" close={close}>
          <Help />
        </Dialog>
      )}
      {(modal === 'reset' || modal === 'sample') && (
        <Dialog title={modal === 'reset' ? 'Reset session?' : 'Use sample data?'} close={close}>
          <p>This clears both files, your settings and any review decisions from memory.</p>
          <div className="actions">
            <button onClick={close}>Cancel</button>
            <button className="action" onClick={modal === 'reset' ? reset : sample}>
              {modal === 'reset' ? 'Reset session' : 'Load examples'}
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}
