/**
 * "Podsumowanie" — the factual half of a travel's story.
 *
 * `TravelSummary` is written by AI or by hand and stored in `travels.data.summary`.
 * `SummaryMetrics` is computed server-side on every request and never stored —
 * it is also what the model receives so it never has to invent a number.
 */

export interface SummaryLandmark {
  name: string
  type?: string
  whatItIs?: string
  builtWhen?: string | null
  whyItMatters?: string
  /** True when an activity of this trip matches the landmark. */
  visitedByUs?: boolean
}

export interface SummaryDish {
  dish: string
  description?: string
  whereFrom?: string | null
}

export interface SummaryNearby {
  name: string
  distanceKm?: number | null
  whatItIs?: string
}

export interface SummarySource {
  label: string
  url: string
  licence?: string
}

export interface SummaryPlace {
  city: string
  country?: string
  region?: string | null
  coordinates?: [number, number] | null
  daysHere?: number
  nights?: number
  arrivedBy?: string | null
  intro?: string
  history?: string | null
  layout?: string | null
  rhythm?: string | null
  gettingAround?: string | null
  landmarks?: SummaryLandmark[]
  localFood?: SummaryDish[]
  nearby?: SummaryNearby[]
  facts?: string[]
  sources?: SummarySource[]
}

export interface SummaryAttraction {
  expenseItemId?: string | null
  name: string
  city?: string | null
  whatItIs?: string
  history?: string | null
  whatToSee?: string[]
  practical?: {
    opening?: string | null
    tickets?: string | null
    howLong?: string | null
    tips?: string[]
  }
  facts?: string[]
  sources?: SummarySource[]
}

export interface ClimateNormal {
  month: number
  monthName?: string
  tempMin?: number | null
  tempMax?: number | null
  precipMm?: number | null
  rainyDays?: number | null
}

export interface ActualWeatherDay {
  date: string
  tempMin?: number | null
  tempMax?: number | null
  precipMm?: number | null
}

export interface SummaryClimate {
  periodLabel?: string | null
  byCity?: Array<{
    city: string
    coordinates?: [number, number]
    monthlyNormals?: ClimateNormal[]
    actualDuringTrip?: ActualWeatherDay[]
    notes?: string | null
  }>
}

export interface SummaryRouteLeg {
  order?: number
  city: string
  country?: string
  arrival?: string | null
  departure?: string | null
  nights?: number
  transportIn?: string | null
  whatWasDone?: string[]
}

export interface SummaryEvent {
  name: string
  when?: string
  city?: string | null
  description?: string
  happenedDuringTrip?: boolean
}

export interface TravelSummary {
  headline?: string
  lead?: string
  narrative?: string
  phases?: Array<{ label: string; dateFrom?: string; dateTo?: string; description?: string }>
  route?: SummaryRouteLeg[]
  coverage?: {
    citiesVisited?: number
    citiesDescribed?: number
    attractionsVisited?: number
    kmTotal?: number
    nights?: number
  }
  places?: SummaryPlace[]
  attractions?: SummaryAttraction[]
  climate?: SummaryClimate
  seasonContext?: string | null
  culture?: {
    languageNotes?: string | null
    etiquette?: string[]
    customs?: string[]
    religion?: string | null
    artAndArchitecture?: string | null
    musicAndFilm?: string | null
  }
  events?: SummaryEvent[]
  context?: {
    economy?: string | null
    dailyLife?: string | null
    recentHistory?: string | null
  }
  practical?: {
    currency?: { code?: string | null; notes?: string | null }
    payments?: string | null
    language?: string | null
    connectivity?: string | null
    power?: { plug?: string | null; voltage?: string | null }
    transportBetweenCities?: string[]
    openingHours?: string | null
    tipping?: string | null
    safetyNotes?: string | null
    healthNotes?: string | null
    timezone?: string | null
    entryRules?: string | null
  }
  glossary?: Array<{ term: string; meaning: string }>
  sources?: SummarySource[]
  generatedAt?: string
  generatedBy?: string
  editedAt?: string
}

export interface SummaryMetrics {
  travelId: string
  name?: string
  startDate?: string
  endDate?: string
  days: number
  countries: string[]
  participants: string[]
  counts: {
    cities: number
    accommodations: number
    nights: number
    flights: number
    carTrips: number
    otherTransports: number
    activities: number
    purchases: number
    photos: number
  }
  distance: {
    totalKm: number
    flightKm: number
    carKm: number
    otherKm: number
    byMode: Array<{ mode: string; km: number }>
  }
  cost: {
    totalPln: number
    perDayPln?: number | null
    perPersonPln?: number | null
    byCategory: Array<{ category: string; amountPln: number }>
    bySource: Array<{ source: string; amountPln: number }>
    byCurrency: Array<{ currency: string; amount: number }>
    mostExpensiveDay?: { date: string; costPln: number; events: number } | null
  }
  daily: Array<{ date: string; costPln: number; events: number }>
  cities: Array<{
    city: string
    country: string
    nights: number
    activities: number
    accommodations: string[]
    coordinates?: [number, number] | null
    dates: string[]
  }>
  activities: Array<{
    id?: string
    name?: string
    date?: string
    city?: string
    category?: string
    subcategory?: string
    coordinates?: [number, number] | null
  }>
  exchangeRates: Record<string, number>
}

export type SummaryScope =
  | 'all' | 'narrative' | 'places' | 'attractions' | 'climate' | 'culture' | 'practical'
