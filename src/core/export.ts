import write, { type Cell, type FileContent, type Sheet } from 'write-excel-file/universal-single-thread'
import type { Session, Table, Value } from '../types'
import { moneyText } from './money'
import { display } from './text'
import { resultTable, summary, totals, union } from './results'

export const downloads = {
  report: 'Complete workbook',
  missing: 'Missing records',
  matched: 'Matched records',
  difference: 'Amount discrepancies',
  combined: 'Combined records',
  updated: 'Updated main document',
}
export type Download = keyof typeof downloads
type Page = Sheet<FileContent>

function excelCell(v: Value, total = false): Cell {
  const style = total ? { fontWeight: 'bold' as const, backgroundColor: '#DDEEE7', height: 22 } : {}
  if (typeof v === 'bigint') {
    const text = moneyText(v, false)
    if (text.replace(/[-.]/g, '').replace(/^0+|0+$/g, '').length <= 15) {
      return {
        value: Number(text),
        type: Number,
        format: '#,##0.00####;[Red](#,##0.00####);0.00',
        ...style,
      }
    }
    return { value: text, type: String, ...style }
  }
  // Explicit text cells keep user content out of the formula and hyperlink APIs.
  if (typeof v === 'string') {
    if (v.length > 32767)
      throw new Error('A text cell exceeds the Excel limit of 32,767 characters. Export CSV instead.')
    return { value: v, type: String, ...style }
  }
  return v
}

function worksheet(sheet: string, headers: string[], values: Value[][], footer?: Value[]): Page {
  const data: Page['data'] = [
    headers.map((value) => ({
      type: String,
      value,
      fontWeight: 'bold',
      backgroundColor: '#155747',
      textColor: '#FFFFFF',
      height: 26,
      alignVertical: 'center',
    })),
  ]
  const columns = headers.map((h, i) => ({
    width: Math.min(
      56,
      Math.max(14, h.length + 6, ...values.slice(0, 200).map((row) => display(row[i]).length + 4)),
    ),
  }))
  for (const row of values) data.push(row.map((v) => excelCell(v)))
  if (footer) data.push(footer.map((v) => excelCell(v, true)))
  return {
    sheet,
    data,
    columns,
    stickyRowsCount: 1,
    autoFilter: {
      from: { row: 1, column: 1 },
      to: { row: values.length + 1, column: headers.length },
    },
  }
}

function page(name: string, table: Table, footer = true) {
  const sums = totals(table)
  const label = table.headers.findIndex((_, i) => !sums.has(i))
  const values = table.rows.map((row) => row.cells)
  const last = table.headers.map((_, i) => sums.get(i) ?? (i === label ? 'Total' : ''))
  return worksheet(name, table.headers, values, footer && values.length ? last : undefined)
}

function summaryPage(session: Session) {
  const { input, main, result } = session
  const { counts, confirmed, net, pending, percent } = summary(session)
  const [a, b] = input.files
  return worksheet(
    'Summary',
    ['Diconsile · Reconciliation', 'Value'],
    [
      ['Main document', `File ${main + 1}`],
      ['File 1', `${a.filename} · ${a.name}`],
      ['File 2', `${b.filename} · ${b.name}`],
      ['Mode', input.mode],
      ['Tolerance', input.tolerance],
      ['Currency', result.currency || 'Not specified'],
      ['File 1 records', a.rows.length],
      ['File 2 records', b.rows.length],
      ['File 1 total', result.totals[0]],
      ['File 2 total', result.totals[1]],
      ['Net (main − other)', net],
      ['Reconciled', `${percent}%`],
      ['Confirmed matches', confirmed],
      ['Only in File 1', main === 0 ? counts.only : counts.missing],
      ['Only in File 2', main === 1 ? counts.only : counts.missing],
      ['Records to add', counts.missing],
      ['Amount discrepancies', counts.difference],
      ['Duplicate or ambiguous entries', counts.duplicates],
      ['Pending review · both retained', pending],
      ['Invalid rows', counts.invalid],
      ['Combined records', counts.combined],
    ],
  )
}

export async function workbook(session: Session, kind: Download) {
  const pages: Page[] = []
  if (kind === 'report') {
    const first = session.main === 0
    pages.push(
      summaryPage(session),
      page('Matched', resultTable(session, 'matched')),
      page('Only in File 1', resultTable(session, first ? 'only' : 'missing')),
      page('Only in File 2', resultTable(session, first ? 'missing' : 'only')),
      page('Amount Discrepancies', resultTable(session, 'difference')),
      page('Duplicates', resultTable(session, 'duplicates')),
      page('Combined Records', union(session)),
    )
    if (session.result.entries.some((e) => e.status === 'invalid'))
      pages.push(page('Invalid rows', resultTable(session, 'invalid')))
  } else if (kind === 'updated') {
    if (summary(session).pending)
      throw new Error('Choose which records to keep before exporting the updated main document.')
    pages.push(page('Updated main', union(session, true), false))
  } else {
    pages.push(page(downloads[kind], resultTable(session, kind)))
  }
  return write(pages).toArrayBuffer()
}
