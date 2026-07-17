export const TRANSPORT_CONFIG: Record<string, { label: string; color: string }> = {
  flight: { label: 'Lot', color: '#e53e3e' },
  train: { label: 'Pociąg', color: '#3182ce' },
  bus: { label: 'Autobus', color: '#38a169' },
  car: { label: 'Samochód', color: '#dd6b20' },
  taxi: { label: 'Taksówka', color: '#fb923c' },
  ferry: { label: 'Prom', color: '#00b5d8' },
  'tuk-tuk': { label: 'Tuk-tuk', color: '#9f7aea' },
  scooter: { label: 'Skuter', color: '#ed64a6' },
  bicycle: { label: 'Rower', color: '#48bb78' },
  walk: { label: 'Pieszo', color: '#718096' },
  cable_car: { label: 'Kolejka', color: '#805ad5' },
  metro: { label: 'Metro', color: '#2b6cb0' },
  none: { label: '-', color: '#a0aec0' },
}

// ── Canonical transport model ────────────────────────────────────────────────
// The DB stores transport types as English slugs; Polish labels live only here.
// Order defines the tab order for "other" transports in the editor.
export const CANONICAL_TRANSPORT_TYPES = [
  'train', 'bus', 'ferry', 'metro', 'tram', 'taxi', 'walk', 'other',
] as const
export type CanonicalTransportType = (typeof CANONICAL_TRANSPORT_TYPES)[number]

export const TRANSPORT_TYPE_LABELS: Record<string, string> = {
  flight: 'Lot', car: 'Samochód',
  train: 'Pociąg', bus: 'Autobus', ferry: 'Prom', metro: 'Metro',
  tram: 'Tramwaj', taxi: 'Taksówka', walk: 'Pieszo', other: 'Inne',
}

export const TRANSPORT_TYPE_ICONS: Record<string, string> = {
  flight: '✈️', car: '🚗',
  train: '🚆', bus: '🚌', ferry: '⛴️', metro: '🚇',
  tram: '🚊', taxi: '🚕', walk: '🚶', other: '🧭',
}

// Legacy (Polish / non-canonical English) → canonical slug. Kept only so the UI
// stays correct while any un-migrated record is still around; new writes are
// always canonical. See backend/migrations/canonical_model.py (same mapping).
const LEGACY_TRANSPORT_TYPE_MAP: Record<string, string> = {
  'pociąg': 'train', 'pociag': 'train', 'autobus': 'bus', 'prom': 'ferry',
  'tramwaj': 'tram', 'taksówka': 'taxi', 'taksowka': 'taxi', 'pieszo': 'walk',
  'inne': 'other', 'tuk-tuk': 'other', 'tuk_tuk': 'other', 'cable_car': 'other',
  'cablecar': 'other', 'scooter': 'other', 'bicycle': 'other', 'bike': 'other',
  'walking': 'walk', 'foot': 'walk',
}

export function normalizeTransportType(t?: string | null): CanonicalTransportType {
  if (!t) return 'other'
  const v = String(t).trim().toLowerCase()
  if (v in LEGACY_TRANSPORT_TYPE_MAP) return LEGACY_TRANSPORT_TYPE_MAP[v] as CanonicalTransportType
  return (CANONICAL_TRANSPORT_TYPES as readonly string[]).includes(v)
    ? (v as CanonicalTransportType)
    : 'other'
}

export function transportTypeLabel(t?: string | null): string {
  const slug = normalizeTransportType(t)
  return TRANSPORT_TYPE_LABELS[slug] ?? 'Inne'
}

export function transportTypeIcon(t?: string | null): string {
  const slug = normalizeTransportType(t)
  return TRANSPORT_TYPE_ICONS[slug] ?? '🧭'
}

/** Editor input string "lat,lng" → canonical [lat, lng] array; undefined if empty/invalid. */
export function parseCoordInput(s?: string | null): [number, number] | undefined {
  if (!s) return undefined
  const p = String(s).split(',').map(x => parseFloat(x.trim()))
  return p.length === 2 && !isNaN(p[0]) && !isNaN(p[1]) ? [p[0], p[1]] : undefined
}

export const SOUVENIR_TYPES: Record<string, string> = {
  Wiza: 'Wiza',
  wiza: 'Wiza',
  magnesy: 'Magnesy',
  pocztówki: 'Pocztówki',
  figurki: 'Figurki',
  tkaniny: 'Tkaniny',
  jedzenie: 'Jedzenie',
  akcesoria: 'Akcesoria',
  pluszak: 'Pluszak',
  sztuka: 'Sztuka',
}

export const EXPENSE_CATEGORIES: Record<string, { label: string; color: string }> = {
  transport: { label: 'Transport', color: '#e53e3e' },
  zakwaterowanie: { label: 'Zakwaterowanie', color: '#3182ce' },
  jedzenie: { label: 'Jedzenie', color: '#38a169' },
  atrakcje: { label: 'Atrakcje', color: '#d69e2e' },
  zakupy: { label: 'Zakupy', color: '#9f7aea' },
  pamiątki: { label: 'Zakupy', color: '#9f7aea' },
  inne: { label: 'Inne', color: '#718096' },
}

export const ATTRACTION_SUBCATEGORY_LABELS: Record<string, string> = {
  muzeum: 'Muzeum',
  zabytek: 'Zabytek',
  zoo: 'Zoo',
  natura: 'Natura',
  park: 'Park',
  kościół: 'Kościół',
  świątynia: 'Świątynia',
  'punkt widokowy': 'Punkt widokowy',
  plaża: 'Plaża',
  rynek: 'Rynek',
  'centrum handlowe': 'Centrum handlowe',
  restauracja: 'Restauracja',
  dostawa: 'Dostawa',
  kawiarnia: 'Kawiarnia',
  'street food': 'Street Food',
  'fast food': 'Fast Food',
  bar: 'Bar',
}
