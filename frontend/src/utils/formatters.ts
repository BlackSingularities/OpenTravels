import { format, parseISO } from 'date-fns'
import { pl } from 'date-fns/locale'

export function formatDate(dateStr?: string, fmt = 'd MMM yyyy'): string {
  if (!dateStr) return '—'
  try {
    return format(parseISO(dateStr.split('T')[0]), fmt, { locale: pl })
  } catch {
    return dateStr
  }
}

export function formatDateRange(start?: string, end?: string): string {
  if (!start || !end) return '—'
  const s = formatDate(start, 'd MMM')
  const e = formatDate(end, 'd MMM yyyy')
  return `${s} – ${e}`
}

export function formatDuration(value?: number | string): string {
  if (value == null || value === '') return '—'
  let totalMinutes: number
  if (typeof value === 'string') {
    // Handle "HH:MM:SS" or "HH:MM" format
    const parts = value.split(':').map(Number)
    totalMinutes = (parts[0] || 0) * 60 + (parts[1] || 0)
  } else {
    totalMinutes = value
  }
  if (!totalMinutes) return '—'
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  return m > 0 ? `${h}h ${m}m` : `${h}h`
}

export function formatDistance(km?: number): string {
  if (!km) return '—'
  return km >= 1000
    ? `${(km / 1000).toFixed(1)} tys. km`
    : `${Math.round(km)} km`
}

export function formatCurrency(amount?: number, currency = 'PLN'): string {
  if (amount == null) return '—'
  return new Intl.NumberFormat('pl-PL', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount)
}

export function formatPln(amount?: number): string {
  return formatCurrency(amount, 'PLN')
}

export function formatPriceWithPln(
  amount?: number,
  currency = 'PLN',
  pricePln?: number,
): string {
  if (amount == null || amount === 0) return '—'
  if (!currency || currency === 'PLN') return formatCurrency(amount, 'PLN')
  const base = formatCurrency(amount, currency)
  if (pricePln != null && pricePln > 0) return `${base} (≈ ${formatCurrency(pricePln, 'PLN')})`
  return base
}

export function pluralize(n: number, one: string, few: string, many: string): string {
  if (n === 1) return `${n} ${one}`
  if (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)) return `${n} ${few}`
  return `${n} ${many}`
}
