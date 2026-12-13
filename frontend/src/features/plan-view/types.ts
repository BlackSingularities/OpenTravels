/** Plan visualisation (`travels.data.planView`) — mirrors backend/app/services/plan_view_service.py. */

export type PvItemKind = 'transport' | 'flight' | 'stay' | 'sight' | 'activity' | 'free' | 'note'
export type PvMode = 'walk' | 'train' | 'bus' | 'ferry' | 'metro' | 'tram' | 'taxi' | 'car' | 'bike' | 'flight' | 'other'
export type PvStatus = 'planned' | 'done' | 'skipped'
export type PvSourceKind = 'flight' | 'accommodation' | 'otherTransport' | 'carTrip' | 'activity' | 'purchase'

export interface PvPoint { name: string; lat?: number; lon?: number }
export interface PvRef { kind: PvSourceKind; id: string }

export interface PvItem {
  id: string
  kind: PvItemKind
  title: string
  time?: string
  endTime?: string
  place?: PvPoint
  from?: PvPoint
  to?: PvPoint
  mode?: PvMode
  operator?: string
  duration?: number
  distanceKm?: number
  schedule?: string
  price?: number
  priceTotal?: number
  currency?: string
  priceBasis?: 'person' | 'group'
  priceNote?: string
  note?: string
  path?: [number, number][]
  booking?: { required: boolean; ref?: string; link?: string; status?: 'todo' | 'done' }
  alternatives?: string[]
  source?: PvRef
  recordRef?: PvRef
  status: PvStatus
  optional?: boolean
}

export interface PvDay {
  id: string
  date: string
  title: string
  base: string
  summary: string
  items: PvItem[]
  notes?: string[]
  pace?: string
  updatedAt: string
}

export interface PvBooking {
  id: string
  title: string
  status: 'todo' | 'done'
  detail?: string
  ref?: string
  forDate?: string
  due?: string
  itemId?: string
  link?: string
  price?: number
  currency?: string
  source?: PvRef
}

export interface PlanViewDoc {
  version: 1
  party: Array<{ name: string; age?: number }>
  generatedAt?: string
  model?: string
  author?: string
  /** Web pages the plan is based on. */
  sources?: Array<{ url: string; title: string }>
  modules: {
    overview?: { title: string; lede: string; highlights: string[]; updatedAt: string }
    days?: PvDay[]
    bookings?: { items: PvBooking[]; updatedAt: string }
    tips?: { items: Array<{ tone: 'info' | 'tip' | 'warn'; text: string }>; updatedAt: string }
  }
}

export interface PvFacts {
  travel: { id: string; name: string; start: string; end: string; days: string[]; nights: number; countries: string[]; cities: Array<{ city: string; dates: string[] }> }
  party: Array<{ name: string; age?: number }>
  people: number
  children: Array<{ name: string; age?: number }>
  flights: Array<{ id: string; number?: string; airline?: string; from: { city?: string; airport?: string; coords?: [number, number] }; to: { city?: string; airport?: string; coords?: [number, number] }; departure: string; arrival: string; price?: number; currency?: string; notes?: string }>
  stays: Array<{ id: string; name: string; city?: string; address?: string; coords?: [number, number]; checkIn: string; checkOut: string; price?: number; currency?: string; provider?: string }>
  transports: Array<{ id: string; type?: string; operator?: string; from?: string; to?: string; departure?: string; arrival?: string; price?: number; currency?: string }>
  activities: Array<{ id: string; kind: string; name: string; date?: string; price?: number; currency?: string }>
}

export interface PlanViewResponse { view: PlanViewDoc | null; facts: PvFacts; tickets: Record<string, string[]> }
