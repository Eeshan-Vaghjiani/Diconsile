import { other, sides } from '../types'
import type { Entry, Session, Side, Tab, Table, TableRow, Value } from '../types'

export function needsChoice(entry: Entry) {
  return entry.status === 'difference' || (entry.status === 'matched' && entry.ambiguous)
}

export function isMissing(entry: Entry, main: Side) {
  return entry.status === (main === 0 ? 'only2' : 'only1')
}
export function retained({ main, decisions }: Session, entry: Entry): readonly Side[] {
  if (!entry.records[0]) return [1]
  if (!entry.records[1]) return [0]
  if (!needsChoice(entry)) return [main]
  const decision = decisions[entry.index]
  if (decision === 'first') return [0]
  if (decision === 'second') return [1]
  return [main, other(main)]
}

export function summary(session: Session) {
  const { input, main, result, decisions } = session
  const counts: Record<Tab, number> = {
    overview: result.entries.length,
    matched: 0,
    missing: 0,
    only: 0,
    difference: 0,
    duplicates: 0,
    combined: 0,
    invalid: 0,
  }
  let pending = 0
  let confirmed = 0
  for (const entry of result.entries) {
    if (entry.ambiguous) counts.duplicates++
    if (needsChoice(entry) && !decisions[entry.index]) pending++
    if (
      entry.status === 'matched' &&
      (!entry.ambiguous || ['first', 'second'].includes(decisions[entry.index]))
    )
      confirmed++
    if (entry.status === 'only1' || entry.status === 'only2')
      counts[isMissing(entry, main) ? 'missing' : 'only']++
    else counts[entry.status]++
    counts.combined += retained(session, entry).length
  }
  const denominator = input.files[0].rows.length + input.files[1].rows.length - confirmed
  const percent = denominator ? Math.round((confirmed / denominator) * 1000) / 10 : 0
  const net = result.totals[main] - result.totals[other(main)]
  return { counts, confirmed, pending, percent, net }
}

export function statusLabel(e: Entry, main: Side) {
  switch (e.status) {
    case 'invalid':
      return 'Invalid'
    case 'difference':
      return 'Discrepancy'
    case 'matched':
      return e.ambiguous ? 'Ambiguous' : 'Matched'
    default:
      return isMissing(e, main) ? 'Missing' : 'Only in main'
  }
}

function inTab(tab: Tab, entry: Entry, main: Side) {
  if (tab === 'overview') return true
  if (tab === 'duplicates') return entry.ambiguous
  if (tab === 'missing') return isMissing(entry, main)
  if (tab === 'only') return isMissing(entry, other(main))
  return tab === entry.status
}

function reviewNote(entry: Entry, session: Session) {
  const decision = session.decisions[entry.index]
  if (decision) return { first: 'Keep File 1', second: 'Keep File 2', both: 'Keep both' }[decision]
  if (needsChoice(entry)) return 'Review · both retained'
  if (entry.ambiguous) return 'Repeated key'
  return entry.records[0]?.issue ?? entry.records[1]?.issue ?? ''
}

export function resultTable(session: Session, tab: Tab): Table {
  if (tab === 'combined') return union(session)
  const { input, result, main } = session
  if (tab === 'missing' || tab === 'only') {
    const i = tab === 'only' ? main : other(main)
    const source = input.files[i]
    const rows = result.entries
      .filter((e) => inTab(tab, e, main))
      .map((entry) => {
        const item = entry.records[i]!
        const cells = source.headers.map((_, c) =>
          c === source.amount ? item.money : (item.row.cells[c] ?? null),
        )
        return {
          cells: [
            statusLabel(entry, main),
            ...cells,
            source.filename,
            item.row.n,
            reviewNote(entry, session),
          ],
          entry,
        }
      })
    return {
      headers: ['Status', ...source.headers, `File ${i + 1}`, 'Source row', 'Review'],
      rows,
      amounts: [source.amount + 1],
    }
  }
  const headers = ['Status']
  const amounts: number[] = []
  const columns = sides.map((i) => {
    const file = input.files[i]
    const visible = new Set([file.id, ...input.extra.map((p) => p[i]), ...file.display])
    visible.delete(-1)
    visible.delete(file.amount)
    for (const c of visible) headers.push(`${file.headers[c]} · ${i + 1}`)
    amounts.push(headers.length)
    headers.push(`File ${i + 1} amount`)
    return [...visible]
  })
  amounts.push(headers.length)
  headers.push('Δ Main', 'File 1 row', 'File 2 row', 'Review')
  const rows: TableRow[] = []
  for (const entry of result.entries) {
    if (!inTab(tab, entry, main)) continue
    const cells: Value[] = [statusLabel(entry, main)]
    for (const side of sides) {
      const item = entry.records[side]
      for (const c of columns[side]) cells.push(item?.row.cells[c] ?? null)
      cells.push(item?.money ?? item?.row.cells[input.files[side].amount] ?? null)
    }
    const a = entry.records[main]?.money
    const b = entry.records[other(main)]?.money
    cells.push(
      a != null && b != null ? a - b : null,
      entry.records[0]?.row.n ?? null,
      entry.records[1]?.row.n ?? null,
      reviewNote(entry, session),
    )
    rows.push({ cells, entry })
  }
  return { headers, amounts, rows }
}

export function union(session: Session, updated = false): Table {
  const { input, mapping, main, result } = session
  const file = input.files[main]
  const headers = [...file.headers]
  if (!updated) headers.push('Source', 'Source row', 'Status', 'Review')
  const rows: TableRow[] = []
  const additions: TableRow[] = []
  const ordered =
    main === 0
      ? result.entries
      : [...result.entries].sort(
          (a, b) => (a.records[main]?.row.n ?? Infinity) - (b.records[main]?.row.n ?? Infinity),
        )
  for (const entry of ordered) {
    const chosen = retained(session, entry)
    for (const side of chosen) {
      const item = entry.records[side]!
      if (updated && side !== main && item.issue) continue
      const cells: Value[] = file.headers.map((_, c) => {
        if (c === file.amount && item.money != null) {
          const original = item.row.cells[input.files[side].amount]
          return updated && side === main && typeof original === 'string' ? original : item.money
        }
        return item.row.cells[side === main ? c : mapping[c]] ?? null
      })
      if (!updated)
        cells.push(`File ${side + 1}`, item.row.n, statusLabel(entry, main), reviewNote(entry, session))
      const added = side !== main && (!entry.records[main] || chosen.length === 2)
      if (added) additions.push({ cells, entry })
      else rows.push({ cells, entry })
    }
  }
  return { headers, amounts: [file.amount], rows: rows.concat(additions) }
}

export function totals({ rows, amounts }: Table) {
  const sums = new Map<number, bigint>()
  for (const i of amounts) {
    let total = 0n
    for (const row of rows) {
      const v = row.cells[i]
      if (typeof v === 'bigint') total += v
    }
    sums.set(i, total)
  }
  return sums
}
