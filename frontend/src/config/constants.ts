// Each hue picked so no two types share a color family (the old palette had
// car/taxi both orange, bus/bicycle both green, tuk-tuk/cable_car both purple,
// train/metro/ferry all blue — impossible to tell apart on a multi-route map).
// Checked with the dataviz-skill validator (OKLab CVD simulation): the six
// most-common-to-co-occur types (flight/car/train/bus/walk/ferry/taxi) clear
// the ≥8 CVD-separation target; walk is deliberately low-chroma (neutral —
// "no vehicle"), which is the one intentional exception to the chroma floor.
export const TRANSPORT_CONFIG: Record<string, { label: string; color: string }> = {
  flight: { label: 'Lot', color: '#dc2626' },
  car: { label: 'Samochód', color: '#78350f' },
  taxi: { label: 'Taksówka', color: '#ca8a04' },
  train: { label: 'Pociąg', color: '#2563eb' },
  metro: { label: 'Metro', color: '#7e22ce' },
  tram: { label: 'Tramwaj', color: '#0d9488' },
  bus: { label: 'Autobus', color: '#059669' },
  bicycle: { label: 'Rower', color: '#65a30d' },
  walk: { label: 'Pieszo', color: '#64748b' },
  ferry: { label: 'Prom', color: '#0284c7' },
  'tuk-tuk': { label: 'Tuk-tuk', color: '#c026d3' },
  scooter: { label: 'Skuter', color: '#e11d48' },
  cable_car: { label: 'Kolejka', color: '#44403c' },
  mixed: { label: 'Trasa mieszana', color: '#b45309' },
  other: { label: 'Inne', color: '#78716c' },
  none: { label: '-', color: '#94a3b8' },
}

// ── Canonical transport model ────────────────────────────────────────────────
// The DB stores transport types as English slugs; Polish labels live only here.
// Order defines the tab order for "other" transports in the editor.
export const CANONICAL_TRANSPORT_TYPES = [
  'train', 'bus', 'ferry', 'metro', 'tram', 'taxi', 'walk', 'bicycle', 'scooter', 'cable_car', 'tuk-tuk', 'mixed', 'other',
] as const
export type CanonicalTransportType = (typeof CANONICAL_TRANSPORT_TYPES)[number]

export const TRANSPORT_TYPE_LABELS: Record<string, string> = {
  flight: 'Lot', car: 'Samochód',
  train: 'Pociąg', bus: 'Autobus', ferry: 'Prom', metro: 'Metro',
  tram: 'Tramwaj', taxi: 'Taksówka', walk: 'Pieszo', bicycle: 'Rower', scooter: 'Skuter',
  cable_car: 'Kolejka', 'tuk-tuk': 'Tuk-tuk', mixed: 'Trasa mieszana', other: 'Inne',
}

export const TRANSPORT_TYPE_ICONS: Record<string, string> = {}

// Legacy (Polish / non-canonical English) → canonical slug. Kept only so the UI
// stays correct while any un-migrated record is still around; new writes are
// always canonical. See backend/migrations/canonical_model.py (same mapping).
const LEGACY_TRANSPORT_TYPE_MAP: Record<string, string> = {
  'pociąg': 'train', 'pociag': 'train', 'autobus': 'bus', 'prom': 'ferry',
  'tramwaj': 'tram', 'taksówka': 'taxi', 'taksowka': 'taxi', 'pieszo': 'walk',
  'inne': 'other', 'tuk_tuk': 'tuk-tuk', 'cablecar': 'cable_car', 'bike': 'bicycle',
  'mieszany': 'mixed', 'mieszana': 'mixed',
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
  return TRANSPORT_TYPE_ICONS[slug] ?? ''
}

/** Editor input string "lat,lng" → canonical [lat, lng] array; undefined if empty/invalid. */
export function parseCoordInput(s?: string | null): [number, number] | undefined {
  if (!s) return undefined
  const p = String(s).split(',').map(x => parseFloat(x.trim()))
  return p.length === 2 && p.every(Number.isFinite) ? [p[0], p[1]] : undefined
}

// ── Unified "Wydatki" (expenses) — activity + purchase, one shared model ──────
export const CURRENCIES = ['PLN', 'EUR', 'USD', 'GBP', 'NOK', 'SEK', 'DKK', 'CZK', 'CHF', 'HUF', 'RON']

export const ACTIVITY_CATEGORIES = [
  'Muzeum', 'Restauracja', 'Atrakcja', 'Sport', 'Natura', 'Kultura', 'Wycieczka', 'Inne',
]
export const PAYMENT_METHODS = ['Gotówka', 'Karta', 'Online', 'Gratis']

// Canonical purchase categories — the dropdown list AND the single source of
// truth for normalizing legacy/lowercase stored values to a display label
// (was split between a StepSouvenirs.tsx dropdown list and this file's
// lowercase-keyed dict, each missing categories the other had).
export const PURCHASE_CATEGORIES = [
  'Wiza', 'Magnesy', 'Pocztówki', 'Figurki', 'Tkaniny', 'Jedzenie', 'Akcesoria',
  'Pluszak', 'Sztuka', 'Koszulka', 'Brelok', 'Alkohol', 'Biżuteria', 'Inne',
]

const _purchaseCategoryByLower: Record<string, string> = Object.fromEntries(
  PURCHASE_CATEGORIES.map(c => [c.toLowerCase(), c])
)

export function purchaseCategoryLabel(raw?: string | null): string {
  if (!raw) return ''
  return _purchaseCategoryByLower[raw.toLowerCase()] ?? raw
}

export const EXPENSE_CATEGORIES: Record<string, { label: string; color: string }> = {
  // Same hues as the --cat-* tokens in styles/tokens.css (charts need hex).
  transport: { label: 'Transport', color: '#c2392d' },
  zakwaterowanie: { label: 'Zakwaterowanie', color: '#2c64a8' },
  jedzenie: { label: 'Jedzenie', color: '#3e8a46' },
  atrakcje: { label: 'Atrakcje', color: '#b7791f' },
  zakupy: { label: 'Zakupy', color: '#8a4fb5' },
  pamiątki: { label: 'Zakupy', color: '#8a4fb5' },
  inne: { label: 'Inne', color: '#6b7c8e' },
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
