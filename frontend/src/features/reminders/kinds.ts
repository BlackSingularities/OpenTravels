import type { ReminderKind } from '../../api/reminders'
import type { AppIconName } from '../../components/icons/AppIcon'
import { t } from '../../i18n'

/** `leads` are the hours of notice offered in the settings. */
export const REMINDER_KINDS: Record<ReminderKind, { icon: AppIconName; label: string; leads: number[] }> = {
  checkin: { icon: 'check', label: t('Odprawa na lot'), leads: [0, 1, 3, 12] },
  departure: { icon: 'plane', label: t('Wylot, odjazd i prom'), leads: [3, 6, 12, 24, 48] },
  stay: { icon: 'hotel', label: t('Zameldowanie w noclegu'), leads: [3, 12, 24, 48] },
  lodging: { icon: 'bed', label: t('Noc bez noclegu'), leads: [72, 168, 336, 720, 1440] },
  ticket: { icon: 'ticket', label: t('Niekupiony bilet z planu'), leads: [24, 72, 168, 336, 720] },
  payment: { icon: 'wallet', label: t('Termin płatności'), leads: [24, 72, 168, 336] },
  cancellation: { icon: 'calendar', label: t('Koniec darmowego anulowania'), leads: [12, 24, 48, 72, 168] },
  document: { icon: 'file', label: t('Ważność i załatwienie dokumentu'), leads: [168, 336, 720, 1440, 2160, 4320] },
}

export const leadLabel = (hours: number) =>
  hours === 0 ? t('od razu') : hours < 48 ? t('{n} h wcześniej', { n: hours }) : t('{n} dni wcześniej', { n: Math.round(hours / 24) })
