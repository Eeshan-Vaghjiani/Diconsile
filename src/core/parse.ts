import * as XLSX from 'xlsx'
import Papa from 'papaparse'
import { currencyOf } from './money'
import type { Book, Cell, Row, Sheet } from '../types'

const maxCells = 2_000_000
export const tooLarge =
  'The file is too large. Use up to 25 MB, 100,000 rows, 512 columns and 2 million cells.'

function meaningful(cells: Cell[]) {
  return cells.some((v) => v != null && String(v).trim() !== '')
}

function csv(bytes: Uint8Array): Sheet {
  const encoding = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le' : 'utf-8'
  const text = new TextDecoder(encoding, { fatal: true }).decode(bytes)
  if (text.includes('\0')) throw new Error('Invalid CSV. Save it as UTF-8 text.')
  const parsed = Papa.parse<string[]>(text, { delimitersToGuess: [',', ';', '\t', '|'] })
  const error = parsed.errors.find((e) => e.code !== 'UndetectableDelimiter')
  if (error) throw new Error(`CSV: ${error.message} near row ${(error.row ?? 0) + 1}.`)
  const rows = parsed.data.map((cells, i) => ({ n: i + 1, cells })).filter((r) => meaningful(r.cells))
  return { name: 'CSV', rows }
}

function excel(bytes: Uint8Array): Sheet[] {
  if (
    !(bytes[0] === 0x50 && bytes[1] === 0x4b) &&
    !(bytes[0] === 0xd0 && bytes[1] === 0xcf) &&
    bytes[0] !== 9
  ) {
    throw new Error('Invalid Excel file. Choose a real XLS or XLSX workbook.')
  }
  const wb = XLSX.read(bytes, {
    type: 'array',
    cellHTML: false,
    cellDates: true,
    cellFormula: true,
    UTC: true,
  })
  return wb.SheetNames.map((name) => {
    const sheet = wb.Sheets[name]
    const byRow = new Map<number, Row>()
    for (const key in sheet) {
      if (!/^[A-Z]+\d+$/.test(key)) continue
      const cell = sheet[key] as XLSX.CellObject
      if (cell.v == null && !cell.f) continue
      const { r, c } = XLSX.utils.decode_cell(key)
      if (c >= 512 || r >= 1048576) throw new Error(tooLarge)
      const row = byRow.get(r) ?? { n: r + 1, cells: [] as Cell[] }
      let v = cell.v
      // SheetJS supplies a cached value, never an evaluated expression.
      if (cell.t === 'e') v = cell.w ?? '#ERROR!'
      else if (v instanceof Date) v = v.toISOString().replace(/T00:00:00.000Z$/, '')
      else if (typeof v === 'number' && cell.w) {
        const currency = currencyOf(cell.w)
        if (currency) (row.currencies ??= {})[c] = currency
        if (/^0\d+$/.test(cell.w)) v = cell.w
      }
      row.cells[c] = v ?? '#UNCALCULATED!'
      byRow.set(r, row)
    }
    const rows = [...byRow.values()].filter((r) => meaningful(r.cells)).sort((a, b) => a.n - b.n)
    return { name, rows }
  })
}

export function parseFile(name: string, buffer: ArrayBuffer): Book {
  if (!/\.(xlsx?|csv)$/i.test(name)) throw new Error('Choose an XLSX, XLS or CSV file.')
  const size = buffer.byteLength
  if (!size) throw new Error('This file is empty.')
  if (size > 25 * 1024 * 1024) throw new Error(tooLarge)
  const bytes = new Uint8Array(buffer)
  const sheets = /\.csv$/i.test(name) ? [csv(bytes)] : excel(bytes)
  let count = 0
  let cells = 0
  for (const sheet of sheets) {
    const width = sheet.rows.reduce((w, r) => Math.max(w, r.cells.length), 0)
    count += sheet.rows.length
    cells += sheet.rows.length * width
    if (width > 512 || count > 100_000 || cells > maxCells) throw new Error(tooLarge)
  }
  if (!count) throw new Error('No data found. Choose a file with non-empty cells.')
  return { name, size, sheets }
}
