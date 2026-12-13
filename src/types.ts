export type Side = 0 | 1
export type Pair<T> = [T, T]
export const sides = [0, 1] as const
export const other = (i: Side): Side => (i === 0 ? 1 : 0)
export type Cell = string | number | boolean | null
export type Value = Cell | bigint
export type Decimal = 'auto' | '.' | ','
export type Mode = 'amount' | 'identifier' | 'custom'

export interface Row {
  n: number
  cells: Cell[]
  currencies?: Record<number, string>
}
export interface Sheet {
  name: string
  rows: Row[]
}
export interface Book {
  name: string
  size: number
  sheets: Sheet[]
}
export interface Columns {
  amount: number
  id: number
  display: number[]
  decimal: Decimal
}
export interface Source extends Columns {
  book: Book
  sheet: number
  header: number
}
export interface Dataset extends Columns, Sheet {
  filename: string
  headers: string[]
}
export interface Settings {
  mode: Mode
  extra: Pair<number>[]
  tolerance: bigint
}
export interface Input extends Settings {
  files: Pair<Dataset>
}
export interface Item {
  row: Row
  money: bigint | null
  issue?: string
  duplicate: boolean
}
export type Status = 'matched' | 'only1' | 'only2' | 'difference' | 'invalid'
export interface Entry {
  index: number
  status: Status
  records: Pair<Item | null>
  ambiguous: boolean
}
export interface Report {
  entries: Entry[]
  totals: Pair<bigint>
  currency: string
}
export type Choice = 'first' | 'second' | 'both'
export interface Session {
  input: Input
  result: Report
  main: Side
  mapping: number[]
  decisions: Record<number, Choice>
}
export type Tab =
  'overview' | 'matched' | 'missing' | 'only' | 'difference' | 'duplicates' | 'combined' | 'invalid'
export interface TableRow {
  cells: Value[]
  entry: Entry
}
export interface Table {
  headers: string[]
  amounts: number[]
  rows: TableRow[]
}
