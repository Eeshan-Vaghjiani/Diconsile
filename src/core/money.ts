import type { Cell, Decimal } from '../types'

const scale = 1_000_000n
const isoCodes = new Set(Intl.supportedValuesOf('currency'))
const symbols: Record<string, string> = {
  $: 'USD',
  '€': 'EUR',
  '£': 'GBP',
  '₹': 'INR',
  '¥': 'JPY',
  '₩': 'KRW',
  '₽': 'RUB',
  '₺': 'TRY',
  '₱': 'PHP',
  '₦': 'NGN',
  '₪': 'ILS',
  '₫': 'VND',
  '฿': 'THB',
}
export function currencyOf(text: string) {
  const token = text
    .toUpperCase()
    .match(/\b[A-Z]{3}\b|\p{Sc}/gu)
    ?.find((t) => isoCodes.has(t) || /\p{Sc}/u.test(t))
  return token ? (symbols[token] ?? token) : ''
}

type Parsed = { value: bigint; currency: string } | { error: string }

export function parseAmount(raw: Cell, decimal: Decimal = 'auto'): Parsed {
  const invalid = { error: 'Invalid amount' }
  if (raw == null || String(raw).trim() === '') return { error: 'Blank amount' }
  if (typeof raw === 'boolean') return invalid
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || Math.abs(raw) > Number.MAX_SAFE_INTEGER) return invalid
    decimal = '.'
  }
  let text = String(raw).trim().toUpperCase()
  if (text.length > 96) return invalid
  const accounting = text.startsWith('(') && text.endsWith(')')
  if (accounting) text = text.slice(1, -1).trim()
  text = text.replace(/^−/, '-')
  const parts = /^([+-]?)\s*([A-Z]{3}|\p{Sc})?\s*([+-]?)\s*([\d.,'’\s]+?)\s*([A-Z]{3}|\p{Sc})?$/u.exec(
    text,
  )
  if (!parts) return invalid
  const [, start, prefix, end, digits, suffix] = parts
  const unit = prefix || suffix || ''
  const currency = currencyOf(unit)
  if ((prefix && suffix) || (unit && !currency) || (start && end) || (accounting && (start || end)))
    return invalid

  const dots = digits.split('.').length - 1
  const commas = digits.split(',').length - 1
  let point: string = decimal
  if (decimal === 'auto') {
    point = ''
    if (dots && commas) point = digits.lastIndexOf('.') > digits.lastIndexOf(',') ? '.' : ','
    else if (dots + commas === 1) {
      if (/^\d{1,3}[.,]\d{3}$/.test(digits))
        return { error: 'Ambiguous amount · select a decimal separator' }
      point = dots ? '.' : ','
    }
  }
  const [whole, fraction = '', ...rest] = point ? digits.split(point) : [digits]
  if (rest.length || !/^\d*$/.test(fraction) || (!fraction && digits !== whole)) return invalid
  if (fraction.replace(/0+$/, '').length > 6) return { error: 'More than 6 decimal places' }
  const grouped = whole.replace(/\s/g, ' ').replace(/’/g, "'")
  if (
    !/^\d*$/.test(whole) &&
    !/^\d{1,3}([.,' ])\d{3}(?:\1\d{3})*$/.test(grouped) &&
    !/^\d{1,2}(?:,\d{2})+,\d{3}$/.test(grouped)
  )
    return invalid
  const integer = grouped.replace(/\D/g, '')
  if (!integer && !fraction) return invalid
  const value = BigInt(integer || '0') * scale + BigInt(fraction.slice(0, 6).padEnd(6, '0'))
  return { value: accounting || start === '-' || end === '-' ? -value : value, currency }
}

export function moneyText(value: bigint, group = true) {
  const abs = value < 0n ? -value : value
  const digits = String(abs / scale)
  const integer = group ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : digits
  const tail = String(abs % scale)
    .padStart(6, '0')
    .replace(/0+$/, '')
    .padEnd(2, '0')
  return `${value < 0n ? '-' : ''}${integer}.${tail}`
}
