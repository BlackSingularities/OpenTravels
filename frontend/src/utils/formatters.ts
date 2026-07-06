import { format, parseISO } from 'date-fns'
import { pl } from 'date-fns/locale'

export function formatDate(dateStr?: string, fmt = 'dd-MM-yyyy'): string {
  if (!dateStr) return '—'
  try {
    return format(parseISO(dateStr), fmt, { locale: pl })
  } catch {
    return dateStr
  }
}

export function formatDateRange(start?: string, end?: string): string {
  if (!start || !end) return '—'
  return `${formatDate(start)} – ${formatDate(end)}`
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
  return new Intl.NumberFormat('pl-PL').format(Math.round(km)) + ' km'
}

export function formatCurrency(amount?: number, currency = 'PLN'): string {
  if (amount == null) return '—'
  const decimals = Math.abs(amount - Math.round(amount)) < 0.005 ? 0 : 2
  return new Intl.NumberFormat('pl-PL', {
    style: 'currency',
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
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
  if (pricePln != null && pricePln > 0)
    return `${formatCurrency(pricePln, 'PLN')} (≈ ${formatCurrency(amount, currency)})`
  return formatCurrency(amount, currency)
}

/** Cena transportu do wyświetlenia na kafelku/modalu — jeśli transport sam nie ma ceny (price <= 0),
 * ale jest powiązany z aktywnością o wspólnym koszcie (sharedCost), pokazujemy jej cenę
 * informacyjnie (fromAttraction: true). Ta kwota nigdy nie wchodzi do żadnych sum — liczy się
 * tylko oryginalne pole `price` przekazane przez wywołującego. */
export function transportDisplayPrice(
  price: number,
  currency: string | undefined,
  pricePln: number | undefined,
  item?: { linkedAttractionPrice?: number; linkedAttractionCurrency?: string },
): { text: string; fromAttraction: boolean } {
  if (price > 0) {
    return { text: formatPriceWithPln(price, currency || 'PLN', pricePln), fromAttraction: false }
  }
  if (item?.linkedAttractionPrice) {
    return {
      text: formatPriceWithPln(item.linkedAttractionPrice, item.linkedAttractionCurrency || 'PLN'),
      fromAttraction: true,
    }
  }
  return { text: '—', fromAttraction: false }
}

export function pluralize(n: number, one: string, few: string, many: string): string {
  if (n === 1) return `${n} ${one}`
  if (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)) return `${n} ${few}`
  return `${n} ${many}`
}
