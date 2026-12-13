import type { Table, Value } from '../types'
import { moneyText } from './money'

export function display(value: Value) {
  return typeof value === 'bigint' ? moneyText(value) : String(value ?? '')
}

export function delimited(table: Table, separator = ',') {
  function escape(value: Value) {
    if (typeof value === 'bigint') return moneyText(value, false)
    if (typeof value !== 'string') return String(value ?? '')
    const text = separator === '\t' ? value.replace(/[\t\r\n]/g, ' ') : value
    const prefix = /^\s*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(text) ? "'" : ''
    return `"${prefix}${text.replace(/"/g, '""')}"`
  }
  const line = (values: Value[]) => values.map(escape).join(separator)
  return [line(table.headers), ...table.rows.map((r) => line(r.cells))].join('\r\n')
}
