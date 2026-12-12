import { t } from '../../i18n'
import type { BookingInfo } from '../../types'
import { formatCurrency, formatDate } from '../../utils/formatters'
import { MAIN } from '../../config/currency'

export interface BookingForm { bookingRef: string; paymentDue: string; amountDue: string; freeCancelUntil: string; checkInOpens: string }

const text = (v?: string | number | null) => v == null ? '' : String(v)

export const bookingForm = (item?: BookingInfo): BookingForm => ({
  bookingRef: text(item?.bookingRef), paymentDue: text(item?.paymentDue).slice(0, 10), amountDue: text(item?.amountDue),
  freeCancelUntil: text(item?.freeCancelUntil).slice(0, 16), checkInOpens: text(item?.checkInOpens).slice(0, 16),
})

/** Empty values are sent as well, so clearing a field persists. */
export const bookingPayload = (f: BookingForm, flight = false) => ({
  bookingRef: f.bookingRef.trim(), paymentDue: f.paymentDue, amountDue: f.amountDue ? parseFloat(f.amountDue) : null, freeCancelUntil: f.freeCancelUntil,
  ...(flight ? { checkInOpens: f.checkInOpens } : {}),
})

/** Label and value pairs for detail windows. */
export const bookingRows = (item: BookingInfo, currency?: string): [string, string][] => ([
  [t('Numer rezerwacji'), text(item.bookingRef)],
  [t('Termin płatności'), item.paymentDue ? formatDate(item.paymentDue) : ''],
  [t('Kwota do zapłaty'), item.amountDue ? formatCurrency(item.amountDue, currency || MAIN) : ''],
  [t('Darmowe anulowanie do'), item.freeCancelUntil ? formatDate(item.freeCancelUntil, 'dd-MM-yyyy HH:mm') : ''],
  [t('Otwarcie odprawy'), item.checkInOpens ? formatDate(item.checkInOpens, 'dd-MM-yyyy HH:mm') : ''],
] as [string, string][]).filter(([, value]) => value)

/** Reservation number and deadlines, shared by transport and accommodation forms. */
export default function BookingFields({ value, onChange, flight }: { value: BookingForm; onChange: (next: BookingForm) => void; flight?: boolean }) {
  const field = (key: keyof BookingForm, label: string, type: string) => (
    <div className="field"><label>{label}</label>
      <input type={type} aria-label={label} {...(type === 'number' ? { min: 0, step: '0.01' } : {})} value={value[key]} onChange={e => onChange({ ...value, [key]: e.target.value })} /></div>
  )
  return (
    <>
      <div className="editor-modal-section-label">{t('Rezerwacja i terminy')}</div>
      <div className="form-row three">
        {field('bookingRef', t('Numer rezerwacji'), 'text')}
        {field('paymentDue', t('Termin płatności'), 'date')}
        {field('amountDue', t('Kwota do zapłaty'), 'number')}
      </div>
      <div className="form-row">
        {field('freeCancelUntil', t('Darmowe anulowanie do'), 'datetime-local')}
        {flight && field('checkInOpens', t('Otwarcie odprawy (puste: reguła linii)'), 'datetime-local')}
      </div>
    </>
  )
}
