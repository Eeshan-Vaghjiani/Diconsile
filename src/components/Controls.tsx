import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeftRight, ChevronDown, Download, Info, X } from 'lucide-react'
import { LiquidGlassEngine } from 'quick-liquid/core'
import { other, sides, type Side } from '../types'
import { letter } from '../core/columns'

export function Menu({
  label,
  title,
  children,
}: {
  label: ReactNode
  title: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    function close(e: Event) {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('focusin', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('focusin', close)
    }
  }, [open])
  return (
    <div
      className="menu"
      ref={box}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setOpen(false)
          box.current?.querySelector('button')?.focus()
        }
      }}
    >
      <button aria-label={title} title={title} aria-expanded={open} onClick={() => setOpen(!open)}>
        {label}
        <ChevronDown size={16} />
      </button>
      {open && (
        <div className="popover" onClick={() => setOpen(false)}>
          {children}
        </div>
      )}
    </div>
  )
}

export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog aria-label={title} ref={ref} onCancel={close}>
      <div className="line">
        <h2>{title}</h2>
        <button className="icon plain" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}

export function Direction({ main, change }: { main: Side; change: (m: Side) => void }) {
  const lens = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!window.ResizeObserver || !CSS.supports('backdrop-filter: blur(1px)')) return
    const glass = new LiquidGlassEngine(lens.current!, {
      quality: 'medium',
      borderRadius: 24,
      blur: 3,
      bezelWidth: 9,
      thickness: 6,
      refractionStrength: 8,
      edgeHighlight: 0.55,
      chromaticAberration: 0,
      specularStrength: 0.14,
      elevation: 0.3,
    })
    return () => glass.destroy()
  }, [])
  return (
    <div className="direction">
      <div className="segment primary" role="group" aria-label="Main document">
        <div className={`lens side-${main}`} aria-hidden ref={lens} />
        {sides.map((i) => (
          <button key={i} aria-pressed={main === i} onClick={() => change(i)}>
            File {i + 1} as Main
          </button>
        ))}
      </div>
      <button
        className="icon swap"
        aria-label="Swap direction"
        title="Swap direction"
        onClick={() => change(other(main))}
      >
        <ArrowLeftRight />
      </button>
    </div>
  )
}

export function ColumnSelect({
  label,
  headers,
  value,
  change,
  placeholder = 'Select column',
  disabled = false,
}: {
  label: string
  headers: string[]
  value: number
  change: (i: number) => void
  placeholder?: string
  disabled?: boolean
}) {
  return (
    <select
      aria-label={label}
      disabled={disabled}
      value={value}
      onChange={(e) => change(+e.target.value)}
    >
      <option value="-1">{placeholder}</option>
      {headers.map((h, i) => (
        <option key={i} value={i}>
          {letter(i)} · {h}
        </option>
      ))}
    </select>
  )
}

export function Tip({ text }: { text: string }) {
  return (
    <span className="tip" tabIndex={0} aria-label={text}>
      <Info size={15} />
      <span role="tooltip">{text}</span>
    </span>
  )
}

export const sampleName = (i: Side) => `Diconsile-File-${i + 1}.xlsx`
export const samplePath = (i: Side) => `${import.meta.env.BASE_URL}examples/${sampleName(i)}`
export function SampleLinks() {
  return sides.map((i) => (
    <a key={i} href={samplePath(i)} download>
      <Download size={16} />
      Sample File {i + 1} · XLSX
    </a>
  ))
}

export function Help() {
  return (
    <div className="help">
      <h3>1. Import two files</h3>
      <p>
        Drop an XLSX, XLS or CSV into each panel. Check the worksheet, header row and highlighted
        columns. Use header row 0 for files without headings.
      </p>
      <div className="links">
        <SampleLinks />
      </div>
      <h3>2. Choose how to match</h3>
      <p>
        <b>Amount only</b> pairs values once, regardless of row order. <b>Identifier + amount</b> also
        finds discrepancies for the same client or reference. <b>Custom</b> uses all selected key pairs
        plus the amount.
      </p>
      <p>
        Identifiers ignore case and extra spaces. Tolerance is an absolute difference. For ambiguous
        values like 1,234, choose the decimal separator in More columns &amp; formats. Compare a single
        currency at a time.
      </p>
      <h3>3. Review and export</h3>
      <p>
        Missing rows are additions to the main file. Swap files at any time. Confirmed matches count once
        toward the reconciliation percentage. Repeated keys and discrepancies stay visible; both
        candidate rows are kept until you decide.
      </p>
      <p>
        Check the column mapping on Combined records. The updated document is a new, values-only sheet.
        Invalid secondary rows stay in the report. Files with up to 100,000 rows, 512 columns, 2 million
        cells and 25 MB are supported.
      </p>
      <p>Your files are processed locally on your device. Nothing is uploaded or stored.</p>
    </div>
  )
}
