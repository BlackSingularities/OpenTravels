/** Trip plan generator — request, plan shape and the user's derived travel style. */

export interface PlanRequest {
  destination: string
  country?: string
  coordinates?: [number, number] | null
  startDate?: string
  endDate?: string
  days?: number
  travelers?: number
  budgetPerDayPln?: number
  budgetTotalPln?: number
  pace?: 'spokojne' | 'umiarkowane' | 'intensywne'
  interests?: string[]
  mustSee?: string[]
  avoid?: string[]
  constraints?: string[]
  notes?: string
}

export interface PlanBlock {
  partOfDay?: string
  time?: string | null
  name: string
  type?: string
  description?: string
  durationMin?: number | null
  costEstimate?: number | null
  currency?: string | null
  coordinates?: [number, number] | null
  bookingNeeded?: boolean
  tip?: string | null
}

export interface PlanTransportLeg {
  from: string
  to: string
  mode?: string
  durationMin?: number | null
  costEstimate?: number | null
}

export interface PlanDay {
  day: number
  date?: string | null
  city?: string
  theme?: string
  intensity?: number
  blocks?: PlanBlock[]
  meals?: Array<{ type?: string; suggestion?: string; cuisine?: string | null; priceBand?: string | null }>
  transportLegs?: PlanTransportLeg[]
  accommodationSuggestion?: string | null
  walkingKmEstimate?: number | null
  backupPlan?: string | null
}

export interface PlanAccommodationOption {
  area: string
  type?: string
  priceBand?: string
  whyThisArea?: string
  pros?: string[]
  cons?: string[]
}

export interface PlanChecklistGroup {
  when: string
  items: Array<{ text: string; done?: boolean }>
}

export interface PlanMeta {
  title?: string
  destination?: { country?: string; region?: string | null; cities?: string[] }
  startDate?: string | null
  endDate?: string | null
  days?: number
  travelers?: number
  budgetBand?: string
  currency?: string
  pace?: string
  themes?: string[]
  styleMatchNotes?: string
  generatedAt?: string
  generatedBy?: string
}

export interface ClimateNormalRow {
  month: number
  monthName?: string
  tempMin?: number | null
  tempMax?: number | null
  precipMm?: number | null
  rainyDays?: number | null
}

export interface TravelPlan {
  id: string
  createdAt?: string
  updatedAt?: string
  convertedTravelId?: string | null
  coordinates?: [number, number] | null
  request?: PlanRequest
  styleProfile?: StyleProfile
  meta?: PlanMeta
  overview?: {
    pitch?: string
    whyItFitsYou?: string[]
    atAGlance?: Array<{ label: string; value: string }>
    bestTimeToGo?: string
    ourDatesVerdict?: string | null
  }
  climate?: {
    whatToExpect?: string
    clothing?: string[]
    monthlyNormals?: ClimateNormalRow[]
    forecast?: Array<{ date: string; tempMin?: number | null; tempMax?: number | null; precipMm?: number | null }>
  }
  budget?: {
    estimatedTotalPln?: number
    perDayPln?: number
    breakdown?: Array<{ category: string; amountPln: number; note?: string }>
    comparedToYourAverage?: string
    savingTips?: string[]
    splurgeWorthIt?: string[]
  }
  itinerary?: PlanDay[]
  accommodationOptions?: PlanAccommodationOption[]
  transport?: {
    gettingThere?: Array<{ mode: string; from?: string; to?: string; durationMin?: number | null; priceBand?: string | null; notes?: string | null }>
    gettingAround?: Array<{ mode: string; cost?: string | null; passes?: string | null; tips?: string | null }>
  }
  food?: {
    mustTry?: Array<{ dish: string; description?: string; whereTypically?: string | null; priceBand?: string | null }>
    drinks?: string[]
    dietaryNotes?: string | null
    etiquette?: string[]
  }
  practical?: {
    visa?: string | null
    entryRequirements?: string | null
    currency?: { code?: string | null; cashVsCard?: string | null }
    phrases?: Array<{ pl: string; local: string; pronunciation?: string | null }>
    power?: { plug?: string | null; voltage?: string | null }
    connectivity?: string | null
    tipping?: string | null
    safety?: { level?: string | null; watchOutFor?: string[]; emergencyNumbers?: string[] }
    health?: { vaccines?: string[]; water?: string | null; pharmacy?: string | null }
    timezone?: string | null
    businessHours?: string | null
    publicHolidays?: string[]
  }
  culture?: {
    etiquette?: string[]
    taboos?: string[]
    dressCode?: string | null
    greetings?: string | null
    festivals?: Array<{ name: string; date: string; description: string }>
  }
  packing?: { essentials?: string[]; climateSpecific?: string[]; documents?: string[]; gadgets?: string[] }
  risks?: Array<{ risk: string; likelihood?: string; mitigation?: string }>
  alternatives?: {
    ifRainy?: string[]
    ifShorter?: string[]
    ifLonger?: string[]
    nearbyDayTrips?: Array<{ name: string; distanceKm?: number | null; durationMin?: number | null; why?: string }>
  }
  checklist?: PlanChecklistGroup[]
  sustainability?: string | null
  accessibility?: string | null
  sources?: Array<{ label: string; url: string; licence?: string }>
}

export interface PlanSummaryRow {
  id: string
  meta: PlanMeta
  createdAt?: string
  convertedTravelId?: string | null
  dayCount: number
}

export interface StyleProfile {
  travelCount: number
  signals?: string[]
  pace?: {
    avgTripDays?: number
    longestTripDays?: number
    shortestTripDays?: number
    activitiesPerDay?: number
    photosPerDay?: number
  }
  budget?: {
    avgPerDayPln?: number
    avgPerTripPln?: number
    categoryShare?: Array<{ category: string; share: number }>
    avgAccommodationPln?: number | null
  }
  transport?: {
    kmShareByMode?: Array<{ mode: string; share: number; km: number }>
    topAirlines?: Array<{ name: string; count: number; share: number }>
    flightCount?: number
    avgFlightKm?: number | null
  }
  accommodation?: {
    avgNightsPerStay?: number | null
    topProviders?: Array<{ name: string; count: number; share: number }>
    amenityPreference?: Array<{ amenity: string; share: number }>
  }
  interests?: {
    topCategories?: Array<{ name: string; count: number; share: number }>
    topSubcategories?: Array<{ name: string; count: number; share: number }>
    purchaseCategories?: Array<{ name: string; count: number; share: number }>
  }
  seasonality?: {
    tripsByMonth?: Array<{ month: number; trips: number }>
    favouriteMonths?: number[]
  }
  geography?: {
    countriesVisited?: Array<{ country: string; trips: number }>
    citiesVisited?: string[]
  }
  party?: { typicalSize?: number | null }
}

/** Which parts of a plan to materialise as real records. */
export interface PlanConvertSelection {
  travel?: boolean
  travelId?: string
  accommodations?: number[]
  days?: Record<string, { blocks?: number[]; transportLegs?: number[] }>
}

export type PlanSection =
  | 'overview' | 'itinerary' | 'budget' | 'accommodation' | 'transport'
  | 'food' | 'practical' | 'culture' | 'packing' | 'alternatives' | 'checklist'
