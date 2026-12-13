import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { readFileSync } from 'node:fs'
import type { Cell, Dataset, Input, Session, Settings } from '../src/types'
import { dataFor, defaultMapping, selectSheet } from '../src/core/columns'
import { moneyText, parseAmount } from '../src/core/money'
import { parseFile } from '../src/core/parse'
import { reconcile } from '../src/core/reconcile'
import { resultTable, summary, union } from '../src/core/results'
import { workbook } from '../src/core/export'
import { delimited } from '../src/core/text'

function dataset(rows: Cell[][]): Dataset {
  return {
    name: 'Sheet1',
    filename: 'test.xlsx',
    rows: rows.map((cells, k) => ({ n: k + 2, cells })),
    headers: ['Client', 'Amount', 'Invoice'],
    amount: 1,
    id: 0,
    display: [],
    decimal: 'auto',
  }
}
function session(first: Cell[][], second: Cell[][], settings: Partial<Settings> = {}): Session {
  const input: Input = {
    files: [dataset(first), dataset(second)],
    mode: 'identifier',
    extra: [],
    tolerance: 0n,
    ...settings,
  }
  return { input, result: reconcile(input), main: 0, mapping: defaultMapping(input, 0), decisions: {} }
}
function csv(text: string) {
  return parseFile('test.csv', new TextEncoder().encode(text).buffer)
}
function examples(): Session {
  const files = [1, 2].map((n) => {
    const name = `Diconsile-File-${n}.xlsx`
    return dataFor(
      selectSheet(parseFile(name, Uint8Array.from(readFileSync(`public/examples/${name}`)).buffer)),
    )
  })
  const input: Input = { files: [files[0], files[1]], mode: 'identifier', tolerance: 0n, extra: [] }
  return { input, result: reconcile(input), main: 0, mapping: defaultMapping(input, 0), decisions: {} }
}

describe('money', () => {
  it.each([
    [0, '0.00'],
    [-12.4, '-12.40'],
    ['(1,500.50)', '-1,500.50'],
    [' -$ 1,500.00', '-1,500.00'],
    [' €12.500,50 ', '12,500.50'],
    ['12\u202f500,50', '12,500.50'],
    ['CHF 12’500.50', '12,500.50'],
    ['₹1,23,455.67', '123,455.67'],
    ['0.000001', '0.000001'],
    ['.5', '0.50'],
    ['12,50', '12.50'],
    ['9007199254740993.01', '9,007,199,254,740,993.01'],
  ])('parses %s exactly', (text, expected) => {
    const parsed = parseAmount(text)
    expect('value' in parsed && moneyText(parsed.value)).toBe(expected)
  })
  it.each([
    null,
    '',
    ' ',
    '1.2.3',
    '1,2.3',
    '1,,200',
    '12x',
    '1.0000001',
    '(-15)',
    '--2',
    true,
    '#VALUE!',
  ])('rejects %s', (value) => {
    expect(parseAmount(value)).toHaveProperty('error')
  })
  it('requires an explicit decimal separator when ambiguous', () => {
    expect(parseAmount('1,234')).toHaveProperty('error')
    expect(parseAmount('1,234', '.')).toMatchObject({ value: 1234_000000n })
    expect(parseAmount('1,234', ',')).toMatchObject({ value: 1_234000n })
    expect(parseAmount(1.234, ',')).toMatchObject({ value: 1_234000n })
  })
  it('totals decimal numbers without accumulating binary rounding errors', () => {
    const s = session(
      [
        ['a', 0.1],
        ['b', 0.2],
      ],
      [['a', 0.3]],
    )
    expect(s.result.totals).toEqual([300000n, 300000n])
  })
  it('refuses mixed currencies', () => {
    expect(() => session([['x', '$1.00']], [['x', '€1.00']])).toThrow(/currencies/)
  })
})

describe('import', () => {
  it('keeps the first transaction in a headerless file even when a client name resembles a heading', () => {
    const source = selectSheet(csv('Client A,100.50\nClient B,200.00'))
    expect(source.header).toBe(0)
    expect(dataFor(source).rows).toHaveLength(2)
  })
  it('skips blank rows, detects offset headers, and preserves row numbers and quoted fields', () => {
    const file = csv('Q1 Ledger\n\nCustomer Name,Total Balance\n\n"Lee, Jo","1,500.50"\n\nA,0\n')
    const source = selectSheet(file)
    expect(source).toMatchObject({ header: 3, amount: 1, id: 0 })
    expect(dataFor(source).rows).toEqual([
      { n: 5, cells: ['Lee, Jo', '1,500.50'] },
      { n: 7, cells: ['A', '0'] },
    ])
  })
  it('handles a semicolon-delimited CSV with a decimal comma', () => {
    const source = selectSheet(csv('Name;Amount\nA;1,20\nB;0,50'))
    expect(dataFor(source).rows[0].cells).toEqual(['A', '1,20'])
  })
  it.each(['xls', 'xlsx'] as const)(
    'reads multiple %s sheets and can override header detection',
    (type) => {
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Intro']]), 'Info')
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          ['A', 11],
          ['B', 13],
        ]),
        'Balances',
      )
      const book = parseFile(`ledger.${type}`, XLSX.write(wb, { bookType: type, type: 'array' }))
      const data = dataFor(selectSheet(book, 1, 0))
      expect(data.name).toBe('Balances')
      expect(data.rows[1].cells).toEqual(['B', 13])
    },
  )
  it('uses cached cells without evaluating Excel formulas', () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ['Name', 'Amount'],
      ['X', 10],
    ])
    ws.B2.f = '1+1'
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Data')
    const book = parseFile('cached.xlsx', XLSX.write(wb, { bookType: 'xlsx', type: 'array' }))
    expect(book.sheets[0].rows[1].cells).toEqual(['X', 10])
  })
  it('rejects empty, invalid, unsupported or malformed files', () => {
    expect(() => csv('')).toThrow(/empty/)
    expect(() => csv('\n \n')).toThrow(/No data/)
    expect(() => parseFile('bad.xlsx', new ArrayBuffer(4))).toThrow(/Invalid Excel/)
    expect(() => parseFile('bad.xlsm', new ArrayBuffer(1))).toThrow(/Choose/)
    expect(() => csv('A,B\n"open,3')).toThrow(/CSV/)
  })
})

describe('one-to-one reconciliation', () => {
  const rows: Cell[][] = [
    ['A', 21],
    ['B', 0],
    ['C', -8],
  ]
  it('reconciles identical sheets once', () => {
    const s = session(rows, rows)
    expect(summary(s)).toMatchObject({
      percent: 100,
      confirmed: 3,
      counts: { combined: 3, difference: 0 },
    })
  })
  it('ignores order, case, and whitespace', () => {
    const s = session(rows, [
      [' c ', -8],
      ['a ', 21],
      [' b', 0],
    ])
    expect(summary(s).confirmed).toBe(3)
  })
  it('reverses missing records, recommendations, and totals without rematching', () => {
    const s = examples()
    expect(s.input.files.map((f) => f.rows.length)).toEqual([9, 9])
    expect(summary(s)).toMatchObject({
      confirmed: 8,
      percent: 80,
      net: 366_800000n,
      counts: { combined: 10, missing: 1, only: 1 },
    })
    expect(resultTable(s, 'missing').rows[0].cells).toContain('Harborlight Books')
    expect(union(s, true).rows.at(-1)?.cells).toEqual(['Harborlight Books', 913_550000n, 'INV-1010'])
    s.main = 1
    s.mapping = defaultMapping(s.input, 1)
    expect(summary(s).net).toBe(-366_800000n)
    expect(resultTable(s, 'missing').rows[0].cells).toContain('Willow & Co.')
    expect(union(s, true).rows.at(-1)?.cells).toEqual(['INV-1009', 1280_350000n, 'Willow & Co.'])
  })
  it('retains a complete union in the main schema with only secondary additions', () => {
    const s = session(rows, [
      ['A', 21],
      ['D', 22],
      ['B', 0],
    ])
    expect(union(s, true).rows.map((r) => r.cells[0])).toEqual(['A', 'B', 'C', 'D'])
    expect(summary(s).counts).toMatchObject({ matched: 2, only: 1, missing: 1 })
  })
  it('distinguishes repeated identifiers using amounts, flags groups and preserves legitimate repetitions', () => {
    const s = session(
      [
        ['A', 10],
        ['A', 20],
        ['A', 20],
      ],
      [
        ['A', 20],
        ['A', 10],
      ],
    )
    expect(summary(s)).toMatchObject({
      counts: { matched: 2, duplicates: 3, only: 1, difference: 0 },
      pending: 2,
    })
    expect(union(s).rows).toHaveLength(5)
    for (const e of s.result.entries) if (e.status === 'matched') s.decisions[e.index] = 'first'
    expect(union(s).rows.map((r) => r.cells[1])).toEqual([10_000000n, 20_000000n, 20_000000n])
  })
  it('uses each amount at most once and allows keeping both ambiguous rows', () => {
    const s = session(
      [
        ['A', '12,500.50'],
        ['B', 12500.5],
      ],
      [['C', '12500.50']],
      { mode: 'amount' },
    )
    expect(summary(s)).toMatchObject({
      confirmed: 0,
      pending: 1,
      counts: { matched: 1, only: 1, duplicates: 2 },
    })
    s.decisions[s.result.entries[0].index] = 'both'
    expect(summary(s)).toMatchObject({ pending: 0, confirmed: 0, counts: { combined: 3 } })
  })
  it('keeps both sides of amount conflicts until explicitly reviewed', async () => {
    const s = session([['a', 10]], [['A', 50]])
    expect(summary(s)).toMatchObject({ pending: 1, counts: { difference: 1, combined: 2 } })
    await expect(workbook(s, 'updated')).rejects.toThrow(/choose/i)
    s.decisions[0] = 'second'
    expect(union(s, true).rows[0].cells[1]).toBe(50_000000n)
    expect(summary(s).counts.combined).toBe(1)
  })
  it('honors the inclusive tolerance boundary and maximizes feasible matches', () => {
    const s = session(
      [
        ['A', 0],
        ['B', 0.05],
      ],
      [
        ['C', 0.05],
        ['D', 0.1],
      ],
      { mode: 'amount', tolerance: 50_000n },
    )
    expect(summary(s).counts.matched).toBe(2)
    expect(summary(s).pending).toBe(2)
    expect(
      summary(session([['X', 1]], [['X', 1.050001]], { tolerance: 50_000n })).counts.difference,
    ).toBe(1)
  })
  it('uses composite keys instead of combining invoices for the same customer', () => {
    const s = session(
      [
        ['X', 5, 'A'],
        ['X', 10, 'B'],
      ],
      [
        ['x', 5, 'B'],
        ['X', 10, 'A'],
      ],
      { mode: 'custom', extra: [[2, 2]] },
    )
    expect(summary(s).counts).toMatchObject({ difference: 2, matched: 0, duplicates: 0 })
  })
  it('reports blank, malformed and ambiguous data without matching it to zero', () => {
    const s = session(
      [
        ['X', null],
        ['Z', '1,234'],
        ['Q', 'oops'],
        ['', 3],
      ],
      [['X', 0]],
    )
    expect(summary(s).counts).toMatchObject({ invalid: 4, matched: 0, missing: 1 })
    expect(s.result.totals).toEqual([3_000000n, 0n])
    expect(union(s).rows).toHaveLength(5)
  })
})

describe('export round trip', () => {
  it('writes the complete report, filtered headers, numerical amounts and exact totals', async () => {
    const s = examples()
    const wb = XLSX.read(await workbook(s, 'report'), { cellStyles: true, cellNF: true })
    expect(wb.SheetNames).toEqual([
      'Summary',
      'Matched',
      'Only in File 1',
      'Only in File 2',
      'Amount Discrepancies',
      'Duplicates',
      'Combined Records',
    ])
    const sheet = wb.Sheets['Combined Records']
    expect(sheet.A11.v).toBe('Harborlight Books')
    expect(sheet.B11).toMatchObject({ t: 'n', v: 913.55 })
    expect(sheet.B12.v).toBe(23884.4)
    expect(sheet.B12.z).toContain('0.00')
    expect(sheet['!autofilter']?.ref).toBe('A1:G11')
    expect(sheet['!cols']?.length).toBe(7)
    expect(wb.Sheets.Matched.C10.v).toBe(21690.5)
  })
  it('preserves the main columns and additions without report metadata or total rows', async () => {
    const wb = XLSX.read(await workbook(examples(), 'updated'))
    const sheet = wb.Sheets['Updated main']
    expect(sheet['!ref']).toBe('A1:C11')
    expect(sheet.C11.v).toBe('INV-1010')
  })
  it('keeps spreadsheet formulas inert, including headers, CSV and clipboard output', async () => {
    const s = session([['  =2+2', -12, '@a']], [['+evil', 25, '-cmd']])
    s.input.files[0].headers[0] = '=HEADER'
    const sheet = XLSX.read(await workbook(s, 'updated')).Sheets['Updated main']
    expect(sheet.A2).toMatchObject({ t: 's', v: '  =2+2' })
    expect(sheet.A2.f).toBeUndefined()
    expect(sheet.A1.f).toBeUndefined()
    for (const sep of [',', '\t']) {
      const text = delimited(union(s), sep)
      expect(text).toContain(`"'=HEADER"`)
      expect(text).toContain(`"'  =2+2"`)
      expect(text).toContain(`"'+evil"`)
      expect(text).toContain(`"'-cmd"`)
      expect(text).toContain('-12.00')
    }
  })
})
