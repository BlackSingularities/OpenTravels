export interface GpxStats {
  pointCount: number
  distanceKm: number
  bbox: [number, number, number, number]
  startCoord?: [number, number]
  endCoord?: [number, number]
  durationMin?: number
  elevationGainM?: number
  elevationLossM?: number
  elevationMaxM?: number
  elevationMinM?: number
}

export interface CurrencyConversion {
  inputAmount: number
  currency: string
  transactionDate?: string | null
  rate: number
  amountPln: number
  requestedDate?: string | null
  effectiveDate?: string | null
  source: 'NBP' | 'PLN' | 'legacy-cache' | string
  table?: 'A' | 'B' | string
}

export interface TravelSummary {
  id: string
  name: string
  description?: string
  startDate: string
  endDate: string
  coverImage?: string
  coverThumbnail?: string
  countries: string[]
  participants: string[]
  durationDays: number
  accommodationCount: number
  timelineCount: number
  citiesCount: number
  tags: string[]
  flightCount?: number
  photoCount?: number
  expenseCount?: number
  totalDistanceKm?: number
  transportCount?: number
  travelTimeMinutes?: number
  mapArcs?: Array<{ from: [number, number]; to: [number, number]; gpsPoints?: [number, number][]; type?: string }>
  mainTransportMode?: string
}

/** What the confirmation says besides the price (config/entityFields.ts, bookingFields). */
export interface BookingInfo {
  bookingRef?: string
  paymentDue?: string
  amountDue?: number
  freeCancelUntil?: string
  /** Flights only; empty means the airline's usual time. */
  checkInOpens?: string
}

export interface Accommodation extends BookingInfo {
  name: string
  city: string
  address: string
  timezone?: string
  /** trip photo ids pinned to this stay (`photos` are pictures of the place) */
  linkedPhotos?: string[]
  checkIn: string
  checkOut: string
  /** Real arrival time, if it differed from the booked `checkIn`. When set, the
   *  rest of the app (timeline, nights, statistics) treats it as the check-in. */
  actualCheckIn?: string
  /** Real departure time, if it differed from the booked `checkOut`. See `actualCheckIn`. */
  actualCheckOut?: string
  price: number
  currency: string
  pricePln?: number
  currencyConversion?: CurrencyConversion
  coordinates?: Coordinates
  /** @deprecated legacy Polish key; migrated to provider */
  usługodawca?: string
  provider?: string
  country?: string
  photos: string[]
  beds?: number
  kitchen: boolean
  wifi: boolean
  airConditioning: boolean
  washingMachine: boolean
  offerlink?: string
  checkInType?: string
  floor?: number
  elevator: boolean
  balcony: boolean
  travelId?: string
  travelName?: string
  travelCountries?: string[]
}

export interface TimelineEvent {
  id?: string
  type: 'activity' | 'flight' | 'transport' | 'accommodation-checkin' | 'accommodation-checkout' | 'purchase'
  date: string
  time?: string
  name?: string
  description?: string
  address?: string
  location?: string
  coordinates?: Coordinates
  photos?: string[]
  price?: number
  currency?: string
  category?: string
  subcategory?: string
  paymentMethod?: string
  notes?: string
  attachments?: string[]
  // transport linking
  linkedTransports?: { id: string; type: string; label: string }[]
  // legacy single-transport fields (kept for reading old records)
  linkedTransportId?: string
  linkedTransportType?: string
  linkedTransportLabel?: string
  sharedCost?: boolean
  // flight-specific
  flightNumber?: string
  airline?: string
  from?: FlightEndpoint | string
  to?: FlightEndpoint | string
  departureTime?: string
  arrivalTime?: string
  duration?: number
  // transport-specific
  transportType?: string
  operator?: string
  vehicle?: string
  distance?: number
  _sortKey?: string
}

// Coordinates are canonically stored as [lat, lng]; the string form is legacy
// and still accepted on read until every record is migrated.
export type Coordinates = string | [number, number]

// Canonical visited-city shape (English keys).
export interface VisitedCity {
  country: string
  city: string
  dates: string[]
}

// Legacy Polish-keyed shape — kept only for reading un-migrated records.
export interface OdwiedzoneMiasto {
  kraj: string
  miasto: string
  daty: string[]
}

/** One cell of a pasted plan table. Short keys keep large sheets small in the travel blob. */
export interface PlanCell {
  v: string
  /** covered by a neighbouring merged cell */
  x?: 1
  cs?: number
  rs?: number
  bg?: string
  fg?: string
  b?: boolean
  i?: boolean
  u?: boolean
  s?: boolean
  fs?: 'sm' | 'lg'
  a?: 'c' | 'r'
  href?: string
  img?: string
}

export interface PlanSheetView {
  headerRow: boolean
  headerCol: boolean
  colors: boolean
  merge: boolean
  transpose: boolean
  density: 'compact' | 'normal' | 'roomy'
  wrap: boolean
}

/** A pasted, free-form plan (spreadsheet or text). Lives only in travel.plan — never linked to records. */
export interface PlanSheet {
  id: string
  title: string
  kind: 'table' | 'text'
  cells?: PlanCell[][]
  text?: string
  view: PlanSheetView
  source?: 'html' | 'tsv' | 'csv' | 'text' | 'manual'
  createdAt?: string
  updatedAt?: string
}

export interface PlanDayRow { id: string; date: string; time: string; place: string; description: string }

export type PlanTransportMode = 'train' | 'bus' | 'car' | 'flight' | 'ferry' | 'walk' | 'bike' | 'taxi' | 'metro' | 'other'
export type PlanPlaceKind = 'city' | 'stay' | 'sight' | 'food' | 'transit' | 'other'

export interface PlanMapPlace {
  id: string; name: string; kind: PlanPlaceKind
  lat?: number; lon?: number; date?: string; nights?: number; note?: string; address?: string
}
export interface PlanLegOption {
  id: string; mode: PlanTransportMode; priceBasis: 'person' | 'group'
  operator?: string; duration?: string; depart?: string; arrive?: string; note?: string
  currency?: string; link?: string; price?: number; chosen?: boolean; estimated?: boolean
}
export interface PlanMapLeg { id: string; from: string; to: string; date?: string; options: PlanLegOption[] }

interface PlanBlockBase { id: string; title?: string }
export type PlanBlock =
  | PlanBlockBase & { type: 'text'; md: string }
  | PlanBlockBase & { type: 'callout'; md: string; tone: 'info' | 'tip' | 'warn' }
  | PlanBlockBase & { type: 'days'; rows: PlanDayRow[] }
  | PlanBlockBase & { type: 'sheet'; sheet: PlanSheet }
  | PlanBlockBase & { type: 'checklist'; items: Array<{ id: string; text: string; done: boolean; due?: string }> }
  | PlanBlockBase & { type: 'map'; places: PlanMapPlace[]; legs: PlanMapLeg[]; people: number; currency: string; note?: string }
  | PlanBlockBase & { type: 'divider' }
  | PlanBlockBase & { type: 'image'; images: Array<{ id: string; url: string; caption?: string }>; md?: string; layout?: 'grid' | 'wide' | 'clip' }
export type PlanBlockType = PlanBlock['type']

/** Travel plan. v2 is a block document; days/notes/sheets are the server-derived legacy view. */
export interface TravelPlan {
  version?: 2
  blocks?: PlanBlock[]
  days: PlanDayRow[]
  notes: string
  sheets?: PlanSheet[]
}

export interface Travel {
  plan?: TravelPlan
  id: string
  name: string
  description?: string
  startDate: string
  endDate: string
  coverImage?: string
  coverThumbnail?: string
  countries: string[]
  participants: string[]
  accommodation: Accommodation[]
  timeline: TimelineEvent[]
  tags: string[]
  visitedCities?: VisitedCity[]
  /** @deprecated legacy Polish-keyed cities; migrated to visitedCities */
  odwiedzone_miasta?: OdwiedzoneMiasto[]
}

export interface FlightEndpoint {
  airport: string
  city: string
  country: string
  location?: string
  timezone?: string
  coordinates?: [number, number]
}

export interface Flight extends BookingInfo {
  /** photo ids (uploads and NAS `lib:` items) tied to the leg in the photo editor */
  photos?: string[]
  id: string
  travelId: string
  flightNumber?: string
  callsign?: string
  airline?: string
  from: FlightEndpoint
  to: FlightEndpoint
  departureTime: string
  arrivalTime: string
  duration?: number
  distance?: number
  aircraft?: string
  registration?: string
  seatNumber?: string
  price: number
  currency: string
  class?: string
  notes?: string
  gpxUrl?: string
  gpxStats?: GpxStats
  csvFile?: string
  ticketFile?: string[]
  ticketUrls?: string[]
  pricePln?: number
  currencyConversion?: CurrencyConversion
  // informational only — price of a linked activity (sharedCost), never counted in totals
  linkedAttractionPrice?: number
  linkedAttractionCurrency?: string
  linkedAttractionName?: string
}

export interface CarTrip extends BookingInfo {
  /** photo ids (uploads and NAS `lib:` items) tied to the leg in the photo editor */
  photos?: string[]
  id: string
  travelId: string
  from: string
  to: string
  date: string
  arrivalDate?: string
  departureTime?: string
  arrivalTime?: string
  vehicle?: string
  owner?: string
  driver?: string
  fromCoordinates?: [number, number]
  toCoordinates?: [number, number]
  distance?: number
  tripCost?: number
  tripCurrency?: string
  fuelCost?: number
  fuelCurrency?: string
  pricePln?: number
  currencyConversions?: {
    tripCost: CurrencyConversion
    fuelCost: CurrencyConversion
  }
  notes?: string
  gpxUrl?: string
  gpxStats?: GpxStats
  // informational only — price of a linked activity (sharedCost), never counted in totals
  linkedAttractionPrice?: number
  linkedAttractionCurrency?: string
  linkedAttractionName?: string
}

export interface OtherTransport extends BookingInfo {
  /** photo ids (uploads and NAS `lib:` items) tied to the leg in the photo editor */
  photos?: string[]
  id: string
  type: string
  travelId: string
  from: string
  to: string
  fromCoordinates?: [number, number]
  toCoordinates?: [number, number]
  timezone?: string
  departureTime?: string
  arrivalTime?: string
  duration?: number
  distance?: number
  operator?: string
  price: number
  currency: string
  notes?: string
  gpxUrl?: string
  gpxStats?: GpxStats
  pricePln?: number
  currencyConversion?: CurrencyConversion
  // informational only — price of a linked activity (sharedCost), never counted in totals
  linkedAttractionPrice?: number
  linkedAttractionCurrency?: string
  linkedAttractionName?: string
}

export interface Photo {
  id: string
  /** Real moment of the shot in UTC (camera = Polish time, phone = local) — set by the API for ordering. */
  takenUtc?: string | null
  travelId: string
  filename: string
  imagePath: string
  thumbnailPath: string
  /** Absent/'photo' for regular photos; 'video' for admin-uploaded clips sharing this same table. */
  mediaType?: 'photo' | 'video'
  /** Length of a video in seconds (NAS / Immich). */
  duration?: number | null
  location?: string
  coordinates?: Coordinates
  date?: string
  time?: string
  timezone?: string
  description?: string
  tags?: string[]
  camera?: string
  lens?: string
  focalLength?: string
  aperture?: string
  shutterSpeed?: string
  iso?: number
  people?: string[]
  /** Original upload byte count — used client-side to spot likely duplicates. */
  fileSize?: number
  /** 'library' = a file linked from the NAS share, never copied into the app.
   *  Its id is prefixed `lib:` and it has no tags or description of its own. */
  source?: 'upload' | 'library'
  /** Library only: starred / hidden from the app (hidden frames stay on the NAS). */
  favorite?: boolean
  hidden?: boolean
  /** Library only: where the coordinates came from. */
  gpsSource?: 'exif' | 'manual' | null
  /** Library only: how the date was established — 'folder' (the day folder),
   *  'month' (only a month folder), 'filename', 'exif' or 'mtime'. */
  dateSource?: 'folder' | 'month' | 'filename' | 'exif' | 'modified' | 'mtime' | null
  /** NAS item: the camera's own (Polish) time; `date` is wall time at the place, in `timezone` */
  datePl?: string | null
  /** Library only: path of the file relative to its configured folder. */
  relPath?: string
  /** Library only: a screen-sized rendition (≤2560 px WebP) rendered from the
   *  original on the NAS — the viewer shows it first and fetches `imagePath`
   *  (the original, often 10–30 MB over SMB) only when zoomed past it. */
  previewPath?: string | null
  /** Library only: pixel size read from the file. */
  width?: number | null
  height?: number | null
}

// Raw, editable record backing the unified "Wydatki" (expenses) table — an
// activity or a purchase, distinguished by `kind`. `category` options depend
// on `kind` (see ACTIVITY_CATEGORIES / PURCHASE_CATEGORIES in config/constants.ts).
export interface ExpenseItem {
  id: string
  travelId: string
  kind: 'activity' | 'purchase'
  category?: string
  subcategory?: string
  name: string
  description?: string
  location?: string
  address?: string
  country?: string
  coordinates?: Coordinates
  date: string
  time?: string
  /** Activities: end hour "HH:MM" on `date` (earlier than `time` = past midnight). */
  endTime?: string
  price?: number
  currency?: string
  pricePln?: number
  currencyConversion?: CurrencyConversion
  paymentMethod?: string
  // purchase-only
  shop?: string
  recipient?: string
  imagePath?: string
  thumbnailPath?: string
  model3dPath?: string
  // activity-only
  linkedTransports?: { id: string; type: string; label: string }[]
  sharedCost?: boolean
  photos?: string[]
  tags?: string[]
  notes?: string
  attachments?: string[]
}

export interface Expense {
  id: string
  travelId: string
  category: string
  subcategory: string
  name: string
  amount: number
  currency: string
  amountPln: number
  currencyConversion?: CurrencyConversion
  currencyConversions?: {
    tripCost: CurrencyConversion
    fuelCost: CurrencyConversion
  }
  date: string
  location?: string
  coordinates?: string | [number, number]
  paymentMethod: string
  description?: string
  notes?: string
  _source: 'accommodation' | 'flight' | 'car' | 'transport' | 'activity' | 'purchase'
}

export interface PaginatedResponse<T> {
  total: number
  page: number
  perPage: number
  totalPages: number
  items: T[]
}

export interface Statistics {
  general: {
    totalTravels: number
    totalCountries: number
    totalCities: number
    totalDays: number
    totalDistanceKm: number
    totalSouvenirs: number
  }
  dashboard: {
    topCountries: Array<{ name: string; visits: number; totalDays: number; lastVisit?: string }>
    longestTravels: Array<{ id: string; name: string; startDate: string; endDate: string; countries: string[]; daysTotal: number }>
    continentStats: Array<{ name: string; countriesCount: number; travels: number; totalDays: number; totalExpenses: number; totalPhotos: number }>
  }
  transport: {
    totalFlights: number
    totalFlightKm: number
    totalFlightMinutes: number
    totalCarKm: number
    topAirports: Array<{ code: string; visits: number }>
    breakdown: Record<string, number>
  }
  financial: {
    totalPln: number
    byCategory: Record<string, number>
    byTravel: Record<string, number>
    avgPerDay: number
  }
  locations: {
    countries: string[]
    continents: Record<string, string[]>
    citiesByCountry: Record<string, string[]>
  }
  photos: {
    total: number
    byCameras: Record<string, number>
  }
  records: {
    longestTravel?: { id: string; name: string }
    mostExpensiveTravel?: { id: string; amountPln: number }
  }
}
