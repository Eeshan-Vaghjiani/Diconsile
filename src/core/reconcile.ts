import { sides } from '../types'
import type { Entry, Input, Item, Pair, Report, Status } from '../types'
import { currencyOf, parseAmount } from './money'
import { normalize } from './columns'

type Valid = Item & { money: bigint }

function compare(a: Valid, b: Valid) {
  return a.money < b.money ? -1 : a.money > b.money ? 1 : a.row.n - b.row.n
}

// Sliding bounds count candidates without materializing every possible pair.
function flagCandidates(items: Valid[], opposite: Valid[], tolerance: bigint) {
  let low = 0
  let high = 0
  for (const [i, item] of items.entries()) {
    while (low < opposite.length && opposite[low].money < item.money - tolerance) low++
    while (high < opposite.length && opposite[high].money <= item.money + tolerance) high++
    const shared =
      high > low &&
      ((i > 0 && items[i - 1].money + tolerance >= opposite[low].money) ||
        (i + 1 < items.length && items[i + 1].money - tolerance <= opposite[high - 1].money))
    item.duplicate =
      shared ||
      high - low > 1 ||
      items[i - 1]?.money === item.money ||
      items[i + 1]?.money === item.money
  }
}

export function reconcile({ files, tolerance, mode, extra }: Input): Report {
  if (tolerance < 0n) throw new Error('Tolerance cannot be negative.')
  const groups = new Map<string, Pair<Valid[]>>()
  const totals: Pair<bigint> = [0n, 0n]
  const units = new Set<string>()
  const entries: Entry[] = []
  const add = (status: Status, first: Item | null, second: Item | null) => {
    entries.push({
      index: entries.length,
      status,
      records: [first, second],
      ambiguous: !!(first?.duplicate || second?.duplicate),
    })
  }
  for (const side of sides) {
    const file = files[side]
    const keys = mode === 'amount' ? [] : [file.id].filter((i) => i >= 0)
    if (mode === 'custom') keys.push(...extra.map((p) => p[side]))
    if (
      file.amount < 0 ||
      (mode !== 'amount' && !keys.length) ||
      keys.some((i) => i < 0 || i === file.amount)
    ) {
      throw new Error('Choose distinct amount and matching columns in both files.')
    }
    if (!file.rows.length)
      throw new Error(`File ${side + 1} has no records. Check its worksheet and header row.`)
    const currencyIndex = file.headers.findIndex((h) => /^(currency|currency code|ccy)$/i.test(h))
    units.add(currencyOf(file.headers[file.amount]))
    for (const row of file.rows) {
      const parsed = parseAmount(row.cells[file.amount], file.decimal)
      const key = keys.map((i) => normalize(row.cells[i]))
      const missing = key.findIndex(
        (v) => !v || /^#(n\/a|error!|ref!|value!|uncalculated!|div\/0!|name\?|num!|null!)$/i.test(v),
      )
      if ('value' in parsed) {
        totals[side] += parsed.value
        units.add(parsed.currency)
        units.add(row.currencies?.[file.amount] ?? '')
        if (currencyIndex >= 0) units.add(currencyOf(String(row.cells[currencyIndex] ?? '')))
      }
      if ('error' in parsed || missing >= 0) {
        const item = {
          row,
          money: 'value' in parsed ? parsed.value : null,
          duplicate: false,
          issue: 'error' in parsed ? parsed.error : `Missing or invalid ${file.headers[keys[missing]]}`,
        }
        add('invalid', side === 0 ? item : null, side === 1 ? item : null)
        continue
      }
      const token = JSON.stringify(key)
      const group = groups.get(token) ?? [[], []]
      group[side].push({ row, money: parsed.value, duplicate: false })
      groups.set(token, group)
    }
  }
  units.delete('')
  if (units.size > 1)
    throw new Error(
      `Different currencies detected (${[...units].join(', ')}). Reconcile one currency at a time.`,
    )

  for (const [a, b] of groups.values()) {
    a.sort(compare)
    b.sort(compare)
    if (mode === 'amount') {
      flagCandidates(a, b, tolerance)
      flagCandidates(b, a, tolerance)
    } else {
      if (a.length > 1) for (const item of a) item.duplicate = true
      if (b.length > 1) for (const item of b) item.duplicate = true
    }
    // Pair the earliest feasible amounts to maximize one-to-one matches.
    const left: Valid[] = []
    const right: Valid[] = []
    let i = 0
    let j = 0
    while (i < a.length && j < b.length) {
      const delta = a[i].money - b[j].money
      if (delta < -tolerance) left.push(a[i++])
      else if (delta > tolerance) right.push(b[j++])
      else add('matched', a[i++], b[j++])
    }
    while (i < a.length) left.push(a[i++])
    while (j < b.length) right.push(b[j++])
    const conflicts = mode === 'amount' ? 0 : Math.min(left.length, right.length)
    for (let k = 0; k < conflicts; k++) add('difference', left[k], right[k])
    for (let k = conflicts; k < left.length; k++) add('only1', left[k], null)
    for (let k = conflicts; k < right.length; k++) add('only2', null, right[k])
  }
  entries.sort(
    (a, b) =>
      (a.records[0]?.row.n ?? Infinity) - (b.records[0]?.row.n ?? Infinity) ||
      (a.records[1]?.row.n ?? 0) - (b.records[1]?.row.n ?? 0),
  )
  return { entries, totals, currency: [...units][0] ?? '' }
}
