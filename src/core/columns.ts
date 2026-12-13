import { parseAmount } from './money'
import type { Book, Dataset, Input, Sheet, Side, Source } from '../types'
import { other } from '../types'

export const normalize = (v: unknown) =>
  String(v ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
const amountWords =
  /\b(amount|balance|total|value|price|payment|debit|credit|paid|sum|amt|cost|due|charge|net|gross)\b/
const idWords =
  /\b(client|customer|name|account|holder|identifier|id|invoice|ref|reference|transaction|vendor|payee|code|description)\b/

export function letter(i: number): string {
  return (i >= 26 ? letter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))
}

function score(v: unknown, words: RegExp) {
  const label = normalize(v).replace(/[_-]/g, ' ')
  return words.test(label) ? 1 : 0
}
export function detectHeader(sheet: Sheet) {
  let best = 0
  let header = 0
  for (const row of sheet.rows.slice(0, 40)) {
    // A data row like "Client A, 100" can contain header keywords.
    if (
      row.cells.some(
        (v) =>
          typeof v === 'number' ||
          (typeof v === 'string' &&
            /\d/.test(v) &&
            ('value' in parseAmount(v) || /^\d{1,3}[.,]\d{3}$/.test(v.trim()))),
      )
    )
      continue
    const labels = row.cells.filter((v) => typeof v === 'string' && v.trim() && !/\d/.test(v))
    const hits = labels.filter((v) => score(v, amountWords) || score(v, idWords))
    const weight =
      hits.length * 5 + labels.length - (row.cells.filter((v) => v != null).length - labels.length) * 2
    if (weight > best && (hits.length || labels.length >= 2)) {
      best = weight
      header = row.n
    }
    if (hits.some((v) => score(v, amountWords)) && hits.length > 1) break
  }
  return header
}

export function dataFor(source: Source): Dataset {
  const { book, sheet, header, amount, id, display, decimal } = source
  const selected = book.sheets[sheet]
  const rows = selected.rows.filter((r) => r.n > header)
  const labels = selected.rows.find((r) => r.n === header)?.cells ?? []
  const width = rows.reduce((w, r) => Math.max(w, r.cells.length), labels.length)
  const headers = Array.from(
    { length: width },
    (_, i) => String(labels[i] ?? '').trim() || `Column ${letter(i)}`,
  )
  return { name: selected.name, filename: book.name, headers, rows, amount, id, display, decimal }
}

export function selectSheet(book: Book, sheet = 0, header = detectHeader(book.sheets[sheet])): Source {
  const source: Source = { book, sheet, header, amount: -1, id: -1, display: [], decimal: 'auto' }
  const { headers, rows } = dataFor(source)
  const sample = rows.slice(0, 30)
  let max = 0
  let bestId = 0
  for (const [i, label] of headers.entries()) {
    const numeric = sample.filter((r) => 'value' in parseAmount(r.cells[i])).length
    const rating = score(label, amountWords) * 5 + numeric / (sample.length || 1) - score(label, idWords)
    if (rating > max) {
      max = rating
      source.amount = i
    }
  }
  for (const [i, label] of headers.entries()) {
    const rating =
      score(label, idWords) +
      Number(/\b(id|identifier|reference)\b/.test(normalize(label))) +
      2 * Number(/\b(name|holder|client|customer)\b/.test(normalize(label)))
    if (i !== source.amount && rating > bestId) {
      bestId = rating
      source.id = i
    }
  }
  return source
}

export function defaultMapping(input: Input, main: Side) {
  const file = input.files[main]
  const second = input.files[other(main)]
  const matches = new Map<string, number>()
  for (const [i, header] of second.headers.entries()) {
    const key = normalize(header)
    matches.set(key, matches.has(key) ? -1 : i)
  }
  return file.headers.map((label, i) => {
    if (i === file.amount) return second.amount
    const pair = input.extra.find((pair) => pair[main] === i)
    if (pair) return pair[other(main)]
    if (i === file.id && second.id >= 0) return second.id
    const index = matches.get(normalize(label))
    return index === second.amount ? -1 : (index ?? -1)
  })
}
