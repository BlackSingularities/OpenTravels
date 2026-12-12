import {
  CURRENCIES,
  ACTIVITY_CATEGORIES,
  PURCHASE_CATEGORIES,
  PAYMENT_METHODS,
  CANONICAL_TRANSPORT_TYPES,
  TRANSPORT_TYPE_LABELS,
  ATTRACTION_SUBCATEGORY_LABELS,
} from './constants'

/**
 * Declarative description of every editable entity field.
 *
 * Single source of truth for *which* fields exist, what they are called in
 * Polish and whether a human may edit them. The wizard steps and the AI-draft
 * form both render from here, so a field hidden in the normal editor (because
 * the server derives it) is hidden in the AI editor too.
 */

export type FieldKind =
  | 'text'
  | 'textarea'
  | 'markdown'
  | 'number'
  | 'date'
  | 'time'
  | 'datetime'
  | 'select'
  | 'currency'
  | 'tags'
  | 'checkbox'
  | 'coordinates'
  | 'photos'
  | 'attachments'
  | 'objectList'

export interface FieldDef {
  /** Dot path into the entity, e.g. `from.airport`. */
  key: string
  label: string
  kind: FieldKind
  /** Section heading the field is grouped under. */
  group?: string
  options?: string[]
  /**
   * Computed by the backend (`derived_fields.py`) or by an upload endpoint.
   * Never rendered — showing it would invite edits the next save silently
   * discards. Listed here so the schema still documents the full shape.
   */
  derived?: boolean
  placeholder?: string
  rows?: number
  /** Only render when this predicate holds for the whole entity. */
  when?: (data: Record<string, unknown>) => boolean
  /** `objectList` only — the shape of one array item. */
  itemFields?: FieldDef[]
  /** `objectList` only — which item key to show in the row header. */
  itemTitleKey?: string
  /** `objectList` only — label for the "add" button. */
  addLabel?: string
}

export type EntitySection =
  | 'travel'
  | 'accommodation'
  | 'flight'
  | 'carTrip'
  | 'otherTransport'
  | 'timeline'
  | 'souvenir'
  | 'photo'
  | 'summary'

export const SECTION_LABELS: Record<EntitySection, string> = {
  travel: 'Podróż',
  accommodation: 'Nocleg',
  flight: 'Lot',
  carTrip: 'Przejazd samochodem',
  otherTransport: 'Transport',
  timeline: 'Aktywność',
  souvenir: 'Zakup',
  photo: 'Zdjęcie',
  summary: 'Podsumowanie',
}

const CHECK_IN_TYPES = ['Recepcja', 'Samodzielne', 'Skrytka na klucz', 'Keypad', 'Inne']
const FLIGHT_CLASSES = ['Economy', 'Premium Economy', 'Business', 'First']
const TRANSPORT_TYPES = [...CANONICAL_TRANSPORT_TYPES]

const isActivity = (d: Record<string, unknown>) => d.kind !== 'purchase'
const isPurchase = (d: Record<string, unknown>) => d.kind === 'purchase'

const travelFields: FieldDef[] = [
  { key: 'name', label: 'Nazwa podróży', kind: 'text', group: 'Podstawowe' },
  { key: 'description', label: 'Opis', kind: 'markdown', group: 'Podstawowe', rows: 5 },
  { key: 'startDate', label: 'Data rozpoczęcia', kind: 'date', group: 'Podstawowe' },
  { key: 'endDate', label: 'Data zakończenia', kind: 'date', group: 'Podstawowe' },
  { key: 'countries', label: 'Kraje', kind: 'tags', group: 'Zakres' },
  { key: 'participants', label: 'Uczestnicy', kind: 'tags', group: 'Zakres' },
  {
    key: 'visitedCities',
    label: 'Odwiedzone miasta',
    kind: 'objectList',
    group: 'Zakres',
    itemTitleKey: 'city',
    addLabel: '+ Dodaj miasto',
    itemFields: [
      { key: 'country', label: 'Kraj', kind: 'text' },
      { key: 'city', label: 'Miasto', kind: 'text' },
      { key: 'dates', label: 'Daty', kind: 'tags', placeholder: 'RRRR-MM-DD' },
    ],
  },
  { key: 'coverImage', label: 'Zdjęcie okładkowe', kind: 'photos', group: 'Media' },
  { key: 'coverThumbnail', label: 'Miniaturka okładki', kind: 'text', derived: true },
  { key: 'tags', label: 'Tagi', kind: 'tags', derived: true },
]

/** What the confirmation says besides the price; the reminders read these. */
const bookingFields: FieldDef[] = [
  { key: 'bookingRef', label: 'Numer rezerwacji', kind: 'text', group: 'Rezerwacja' },
  { key: 'paymentDue', label: 'Termin płatności', kind: 'date', group: 'Rezerwacja' },
  { key: 'amountDue', label: 'Kwota do zapłaty', kind: 'number', group: 'Rezerwacja' },
  { key: 'freeCancelUntil', label: 'Darmowe anulowanie do', kind: 'datetime', group: 'Rezerwacja' },
]

const accommodationFields: FieldDef[] = [
  { key: 'name', label: 'Nazwa obiektu', kind: 'text', group: 'Podstawowe' },
  { key: 'city', label: 'Miasto', kind: 'text', group: 'Podstawowe' },
  { key: 'address', label: 'Adres', kind: 'text', group: 'Lokalizacja' },
  { key: 'coordinates', label: 'Współrzędne', kind: 'coordinates', group: 'Lokalizacja' },
  { key: 'checkIn', label: 'Zameldowanie (rezerwacja)', kind: 'datetime', group: 'Pobyt' },
  { key: 'checkOut', label: 'Wymeldowanie (rezerwacja)', kind: 'datetime', group: 'Pobyt' },
  { key: 'actualCheckIn', label: 'Rzeczywiste zameldowanie', kind: 'datetime', group: 'Pobyt', placeholder: 'jeśli inne niż rezerwacja' },
  { key: 'actualCheckOut', label: 'Rzeczywiste wymeldowanie', kind: 'datetime', group: 'Pobyt', placeholder: 'jeśli inne niż rezerwacja' },
  { key: 'checkInType', label: 'Sposób zameldowania', kind: 'select', options: CHECK_IN_TYPES, group: 'Pobyt' },
  { key: 'beds', label: 'Liczba łóżek', kind: 'text', group: 'Pobyt' },
  { key: 'floor', label: 'Piętro', kind: 'text', group: 'Pobyt' },
  { key: 'price', label: 'Cena', kind: 'number', group: 'Koszt' },
  { key: 'currency', label: 'Waluta', kind: 'select', options: CURRENCIES, group: 'Koszt' },
  ...bookingFields,
  { key: 'provider', label: 'Usługodawca', kind: 'text', group: 'Rezerwacja' },
  { key: 'offerlink', label: 'Link do oferty', kind: 'text', group: 'Rezerwacja' },
  { key: 'wifi', label: 'WiFi', kind: 'checkbox', group: 'Udogodnienia' },
  { key: 'kitchen', label: 'Kuchnia', kind: 'checkbox', group: 'Udogodnienia' },
  { key: 'airConditioning', label: 'Klimatyzacja', kind: 'checkbox', group: 'Udogodnienia' },
  { key: 'washingMachine', label: 'Pralka', kind: 'checkbox', group: 'Udogodnienia' },
  { key: 'elevator', label: 'Winda', kind: 'checkbox', group: 'Udogodnienia' },
  { key: 'balcony', label: 'Balkon', kind: 'checkbox', group: 'Udogodnienia' },
  { key: 'photos', label: 'Zdjęcia', kind: 'photos', group: 'Media' },
  { key: 'notes', label: 'Notatki', kind: 'textarea', group: 'Media', rows: 3 },
  { key: 'timezone', label: 'Strefa czasowa', kind: 'text', derived: true },
  { key: 'pricePln', label: 'Cena w PLN', kind: 'number', derived: true },
  { key: 'currencyConversion', label: 'Zapisany kurs waluty', kind: 'text', derived: true },
  { key: 'country', label: 'Kraj', kind: 'text', derived: true },
]

const flightFields: FieldDef[] = [
  { key: 'from.city', label: 'Miasto wylotu', kind: 'text', group: 'Wylot' },
  { key: 'from.airport', label: 'Lotnisko wylotu (IATA)', kind: 'text', group: 'Wylot', placeholder: 'WAW' },
  { key: 'from.country', label: 'Kraj wylotu', kind: 'text', group: 'Wylot' },
  { key: 'from.coordinates', label: 'Współrzędne wylotu', kind: 'coordinates', group: 'Wylot' },
  { key: 'departureTime', label: 'Czas wylotu', kind: 'datetime', group: 'Wylot' },
  { key: 'to.city', label: 'Miasto przylotu', kind: 'text', group: 'Przylot' },
  { key: 'to.airport', label: 'Lotnisko przylotu (IATA)', kind: 'text', group: 'Przylot', placeholder: 'CDG' },
  { key: 'to.country', label: 'Kraj przylotu', kind: 'text', group: 'Przylot' },
  { key: 'to.coordinates', label: 'Współrzędne przylotu', kind: 'coordinates', group: 'Przylot' },
  { key: 'arrivalTime', label: 'Czas przylotu', kind: 'datetime', group: 'Przylot' },
  { key: 'flightNumber', label: 'Numer lotu', kind: 'text', group: 'Lot' },
  { key: 'callsign', label: 'Znak wywoławczy', kind: 'text', group: 'Lot' },
  { key: 'airline', label: 'Linia lotnicza', kind: 'text', group: 'Lot' },
  { key: 'aircraft', label: 'Typ samolotu', kind: 'text', group: 'Lot' },
  { key: 'registration', label: 'Rejestracja', kind: 'text', group: 'Lot' },
  { key: 'seatNumber', label: 'Miejsce', kind: 'text', group: 'Lot' },
  { key: 'class', label: 'Klasa', kind: 'select', options: FLIGHT_CLASSES, group: 'Lot' },
  { key: 'price', label: 'Cena', kind: 'number', group: 'Koszt' },
  { key: 'currency', label: 'Waluta', kind: 'select', options: CURRENCIES, group: 'Koszt' },
  ...bookingFields,
  { key: 'checkInOpens', label: 'Otwarcie odprawy', kind: 'datetime', group: 'Rezerwacja' },
  { key: 'notes', label: 'Notatki', kind: 'textarea', group: 'Dodatkowe', rows: 3 },
  { key: 'ticketUrls', label: 'Bilety', kind: 'attachments', group: 'Dodatkowe' },
  { key: 'from.timezone', label: 'Strefa czasowa wylotu', kind: 'text', derived: true },
  { key: 'to.timezone', label: 'Strefa czasowa przylotu', kind: 'text', derived: true },
  { key: 'duration', label: 'Czas trwania (min)', kind: 'number', derived: true },
  { key: 'distance', label: 'Dystans (km)', kind: 'number', derived: true },
  { key: 'pricePln', label: 'Cena w PLN', kind: 'number', derived: true },
  { key: 'currencyConversion', label: 'Zapisany kurs waluty', kind: 'text', derived: true },
  { key: 'gpxUrl', label: 'Ślad GPX', kind: 'text', derived: true },
  { key: 'gpxStats', label: 'Statystyki GPX', kind: 'text', derived: true },
  { key: 'csvFile', label: 'Plik FR24', kind: 'text', derived: true },
]

const carTripFields: FieldDef[] = [
  { key: 'from', label: 'Skąd', kind: 'text', group: 'Trasa' },
  { key: 'fromCoordinates', label: 'Współrzędne startu', kind: 'coordinates', group: 'Trasa' },
  { key: 'to', label: 'Dokąd', kind: 'text', group: 'Trasa' },
  { key: 'toCoordinates', label: 'Współrzędne celu', kind: 'coordinates', group: 'Trasa' },
  { key: 'date', label: 'Data wyjazdu', kind: 'date', group: 'Czas' },
  { key: 'departureTime', label: 'Godzina wyjazdu', kind: 'time', group: 'Czas' },
  { key: 'arrivalDate', label: 'Data przyjazdu', kind: 'date', group: 'Czas' },
  { key: 'arrivalTime', label: 'Godzina przyjazdu', kind: 'time', group: 'Czas' },
  { key: 'vehicle', label: 'Pojazd', kind: 'text', group: 'Pojazd' },
  { key: 'owner', label: 'Właściciel', kind: 'text', group: 'Pojazd' },
  { key: 'driver', label: 'Kierowca', kind: 'text', group: 'Pojazd' },
  { key: 'distance', label: 'Dystans (km)', kind: 'number', group: 'Koszt' },
  { key: 'tripCost', label: 'Koszt przejazdu', kind: 'number', group: 'Koszt' },
  { key: 'tripCurrency', label: 'Waluta przejazdu', kind: 'select', options: CURRENCIES, group: 'Koszt' },
  { key: 'fuelCost', label: 'Koszt paliwa', kind: 'number', group: 'Koszt' },
  { key: 'fuelCurrency', label: 'Waluta paliwa', kind: 'select', options: CURRENCIES, group: 'Koszt' },
  ...bookingFields,
  { key: 'notes', label: 'Notatki', kind: 'textarea', group: 'Dodatkowe', rows: 3 },
  { key: 'ticketUrls', label: 'Dokumenty', kind: 'attachments', group: 'Dodatkowe' },
  { key: 'gpxUrl', label: 'Ślad GPX', kind: 'text', derived: true },
  { key: 'gpxStats', label: 'Statystyki GPX', kind: 'text', derived: true },
  { key: 'pricePln', label: 'Koszt w PLN', kind: 'number', derived: true },
  { key: 'currencyConversions', label: 'Zapisane kursy kosztów', kind: 'text', derived: true },
]

const otherTransportFields: FieldDef[] = [
  { key: 'type', label: 'Rodzaj', kind: 'select', options: TRANSPORT_TYPES, group: 'Trasa' },
  { key: 'operator', label: 'Przewoźnik', kind: 'text', group: 'Trasa' },
  { key: 'from', label: 'Skąd', kind: 'text', group: 'Trasa' },
  { key: 'fromCoordinates', label: 'Współrzędne startu', kind: 'coordinates', group: 'Trasa' },
  { key: 'to', label: 'Dokąd', kind: 'text', group: 'Trasa' },
  { key: 'toCoordinates', label: 'Współrzędne celu', kind: 'coordinates', group: 'Trasa' },
  { key: 'departureTime', label: 'Odjazd', kind: 'datetime', group: 'Czas' },
  { key: 'arrivalTime', label: 'Przyjazd', kind: 'datetime', group: 'Czas' },
  { key: 'distance', label: 'Dystans (km)', kind: 'number', group: 'Koszt' },
  { key: 'price', label: 'Cena', kind: 'number', group: 'Koszt' },
  { key: 'currency', label: 'Waluta', kind: 'select', options: CURRENCIES, group: 'Koszt' },
  ...bookingFields,
  { key: 'notes', label: 'Notatki', kind: 'textarea', group: 'Dodatkowe', rows: 3 },
  { key: 'ticketUrls', label: 'Bilety', kind: 'attachments', group: 'Dodatkowe' },
  { key: 'timezone', label: 'Strefa czasowa', kind: 'text', derived: true },
  { key: 'duration', label: 'Czas trwania (min)', kind: 'number', derived: true },
  { key: 'pricePln', label: 'Cena w PLN', kind: 'number', derived: true },
  { key: 'currencyConversion', label: 'Zapisany kurs waluty', kind: 'text', derived: true },
  { key: 'gpxUrl', label: 'Ślad GPX', kind: 'text', derived: true },
  { key: 'gpxStats', label: 'Statystyki GPX', kind: 'text', derived: true },
  { key: 'linkedAttractionPrice', label: 'Cena powiązanej aktywności', kind: 'number', derived: true },
  { key: 'linkedAttractionCurrency', label: 'Waluta powiązanej aktywności', kind: 'text', derived: true },
  { key: 'linkedAttractionName', label: 'Nazwa powiązanej aktywności', kind: 'text', derived: true },
]

/**
 * Activities and purchases share one table (`expenses`, `data.kind`). The AI
 * contract splits them into two sections, so both descriptor lists start from
 * the shared fields and add their own — `when` keeps the other kind's fields
 * out of the form.
 */
const expenseCommonFields = (kind: 'activity' | 'purchase'): FieldDef[] => [
  { key: 'name', label: 'Nazwa', kind: 'text', group: 'Podstawowe' },
  { key: 'date', label: 'Data', kind: 'date', group: 'Podstawowe' },
  { key: 'time', label: 'Godzina', kind: 'time', group: 'Podstawowe' },
  {
    key: 'category',
    label: 'Kategoria',
    kind: 'select',
    options: kind === 'activity' ? ACTIVITY_CATEGORIES : PURCHASE_CATEGORIES,
    group: 'Podstawowe',
  },
  { key: 'location', label: 'Lokalizacja', kind: 'text', group: 'Lokalizacja' },
  { key: 'coordinates', label: 'Współrzędne', kind: 'coordinates', group: 'Lokalizacja' },
  { key: 'price', label: 'Cena', kind: 'number', group: 'Koszt' },
  { key: 'currency', label: 'Waluta', kind: 'select', options: CURRENCIES, group: 'Koszt' },
  { key: 'notes', label: 'Notatki', kind: 'textarea', group: 'Dodatkowe', rows: 3 },
  { key: 'attachments', label: 'Załączniki', kind: 'attachments', group: 'Dodatkowe' },
  { key: 'pricePln', label: 'Cena w PLN', kind: 'number', derived: true },
  { key: 'currencyConversion', label: 'Zapisany kurs waluty', kind: 'text', derived: true },
  { key: 'thumbnailPath', label: 'Miniaturka', kind: 'text', derived: true },
  { key: 'kind', label: 'Rodzaj wpisu', kind: 'text', derived: true },
]

const timelineFields: FieldDef[] = [
  ...expenseCommonFields('activity'),
  { key: 'description', label: 'Opis', kind: 'markdown', group: 'Podstawowe', rows: 4 },
  {
    key: 'subcategory',
    label: 'Podkategoria',
    kind: 'select',
    options: Object.values(ATTRACTION_SUBCATEGORY_LABELS),
    group: 'Podstawowe',
    when: isActivity,
  },
  { key: 'address', label: 'Adres', kind: 'text', group: 'Lokalizacja', when: isActivity },
  { key: 'paymentMethod', label: 'Metoda płatności', kind: 'select', options: PAYMENT_METHODS, group: 'Koszt', when: isActivity },
  { key: 'sharedCost', label: 'Koszt wspólny z transportem', kind: 'checkbox', group: 'Koszt', when: isActivity },
  { key: 'photos', label: 'Zdjęcia', kind: 'photos', group: 'Media', when: isActivity },
  { key: 'linkedTransports', label: 'Powiązane transporty', kind: 'objectList', derived: true },
]

const souvenirFields: FieldDef[] = [
  ...expenseCommonFields('purchase'),
  { key: 'description', label: 'Opis', kind: 'markdown', group: 'Podstawowe', rows: 4 },
  { key: 'country', label: 'Kraj', kind: 'text', group: 'Lokalizacja', when: isPurchase },
  { key: 'shop', label: 'Sklep', kind: 'text', group: 'Zakup', when: isPurchase },
  { key: 'recipient', label: 'Dla kogo', kind: 'text', group: 'Zakup', when: isPurchase },
  { key: 'tags', label: 'Tagi', kind: 'tags', group: 'Zakup', when: isPurchase },
  { key: 'imagePath', label: 'Zdjęcie', kind: 'photos', group: 'Media', when: isPurchase },
  { key: 'model3dPath', label: 'Model 3D', kind: 'text', derived: true },
]

const photoFields: FieldDef[] = [
  { key: 'description', label: 'Opis', kind: 'textarea', group: 'Podstawowe', rows: 3 },
  { key: 'date', label: 'Data', kind: 'date', group: 'Podstawowe' },
  { key: 'time', label: 'Godzina', kind: 'time', group: 'Podstawowe' },
  { key: 'location', label: 'Lokalizacja', kind: 'text', group: 'Lokalizacja' },
  { key: 'coordinates', label: 'Współrzędne', kind: 'coordinates', group: 'Lokalizacja' },
  { key: 'tags', label: 'Tagi', kind: 'tags', group: 'Opis' },
  { key: 'people', label: 'Osoby', kind: 'tags', group: 'Opis' },
  { key: 'camera', label: 'Aparat', kind: 'text', group: 'EXIF' },
  { key: 'lens', label: 'Obiektyw', kind: 'text', group: 'EXIF' },
  { key: 'focalLength', label: 'Ogniskowa', kind: 'text', group: 'EXIF' },
  { key: 'aperture', label: 'Przysłona', kind: 'text', group: 'EXIF' },
  { key: 'shutterSpeed', label: 'Czas naświetlania', kind: 'text', group: 'EXIF' },
  { key: 'iso', label: 'ISO', kind: 'number', group: 'EXIF' },
  { key: 'filename', label: 'Nazwa pliku', kind: 'text', derived: true },
  { key: 'imagePath', label: 'Ścieżka zdjęcia', kind: 'text', derived: true },
  { key: 'thumbnailPath', label: 'Miniaturka', kind: 'text', derived: true },
  { key: 'url', label: 'URL', kind: 'text', derived: true },
  { key: 'timezone', label: 'Strefa czasowa', kind: 'text', derived: true },
]

/**
 * "Podsumowanie" — factual write-up of the trip and the places it went through.
 *
 * Deliberately free of ratings and personal impressions: the tab exists to hold
 * information one could read before visiting, generated from real sources and
 * then corrected by hand.
 */
const summaryFields: FieldDef[] = [
  { key: 'headline', label: 'Tytuł', kind: 'text', group: 'Wprowadzenie' },
  { key: 'lead', label: 'Zdanie wprowadzające', kind: 'textarea', group: 'Wprowadzenie', rows: 2 },
  { key: 'narrative', label: 'Przebieg podróży', kind: 'markdown', group: 'Wprowadzenie', rows: 10 },
  {
    key: 'phases',
    label: 'Etapy wyjazdu',
    kind: 'objectList',
    group: 'Wprowadzenie',
    itemTitleKey: 'label',
    addLabel: '+ Dodaj etap',
    itemFields: [
      { key: 'label', label: 'Nazwa etapu', kind: 'text' },
      { key: 'dateFrom', label: 'Od', kind: 'date' },
      { key: 'dateTo', label: 'Do', kind: 'date' },
      { key: 'description', label: 'Opis', kind: 'textarea', rows: 3 },
    ],
  },
  {
    key: 'route',
    label: 'Trasa',
    kind: 'objectList',
    group: 'Trasa',
    itemTitleKey: 'city',
    addLabel: '+ Dodaj etap trasy',
    itemFields: [
      { key: 'city', label: 'Miasto', kind: 'text' },
      { key: 'country', label: 'Kraj', kind: 'text' },
      { key: 'arrival', label: 'Przyjazd', kind: 'date' },
      { key: 'departure', label: 'Wyjazd', kind: 'date' },
      { key: 'nights', label: 'Nocy', kind: 'number' },
      { key: 'transportIn', label: 'Czym dotarliśmy', kind: 'text' },
      { key: 'whatWasDone', label: 'Co robiliśmy', kind: 'tags' },
    ],
  },
  {
    key: 'places',
    label: 'Miejscowości',
    kind: 'objectList',
    group: 'Miejscowości',
    itemTitleKey: 'city',
    addLabel: '+ Dodaj miejscowość',
    itemFields: [
      { key: 'city', label: 'Miasto', kind: 'text' },
      { key: 'country', label: 'Kraj', kind: 'text' },
      { key: 'region', label: 'Region', kind: 'text' },
      { key: 'coordinates', label: 'Współrzędne', kind: 'coordinates' },
      { key: 'intro', label: 'Czym jest to miasto', kind: 'textarea', rows: 4 },
      { key: 'history', label: 'Historia', kind: 'textarea', rows: 5 },
      { key: 'layout', label: 'Układ miasta i dzielnice', kind: 'textarea', rows: 4 },
      { key: 'rhythm', label: 'Rytm miasta', kind: 'textarea', rows: 3 },
      { key: 'gettingAround', label: 'Poruszanie się', kind: 'textarea', rows: 3 },
      {
        key: 'landmarks',
        label: 'Obiekty',
        kind: 'objectList',
        itemTitleKey: 'name',
        addLabel: '+ Dodaj obiekt',
        itemFields: [
          { key: 'name', label: 'Nazwa', kind: 'text' },
          { key: 'type', label: 'Typ', kind: 'text' },
          { key: 'whatItIs', label: 'Czym jest', kind: 'textarea', rows: 3 },
          { key: 'builtWhen', label: 'Kiedy powstał', kind: 'text' },
          { key: 'whyItMatters', label: 'Dlaczego istotny', kind: 'textarea', rows: 3 },
          { key: 'visitedByUs', label: 'Odwiedzony przez nas', kind: 'checkbox' },
        ],
      },
      {
        key: 'localFood',
        label: 'Kuchnia lokalna',
        kind: 'objectList',
        itemTitleKey: 'dish',
        addLabel: '+ Dodaj potrawę',
        itemFields: [
          { key: 'dish', label: 'Potrawa', kind: 'text' },
          { key: 'description', label: 'Opis', kind: 'textarea', rows: 2 },
          { key: 'whereFrom', label: 'Skąd pochodzi', kind: 'text' },
        ],
      },
      {
        key: 'nearby',
        label: 'W okolicy',
        kind: 'objectList',
        itemTitleKey: 'name',
        addLabel: '+ Dodaj miejsce',
        itemFields: [
          { key: 'name', label: 'Nazwa', kind: 'text' },
          { key: 'distanceKm', label: 'Odległość (km)', kind: 'number' },
          { key: 'whatItIs', label: 'Czym jest', kind: 'textarea', rows: 2 },
        ],
      },
      { key: 'facts', label: 'Ciekawostki', kind: 'tags' },
    ],
  },
  {
    key: 'attractions',
    label: 'Odwiedzone obiekty',
    kind: 'objectList',
    group: 'Odwiedzone obiekty',
    itemTitleKey: 'name',
    addLabel: '+ Dodaj obiekt',
    itemFields: [
      { key: 'name', label: 'Nazwa', kind: 'text' },
      { key: 'city', label: 'Miasto', kind: 'text' },
      { key: 'whatItIs', label: 'Czym jest', kind: 'textarea', rows: 3 },
      { key: 'history', label: 'Historia', kind: 'textarea', rows: 4 },
      { key: 'whatToSee', label: 'Co zobaczyć', kind: 'tags' },
      { key: 'practical.opening', label: 'Godziny otwarcia', kind: 'text' },
      { key: 'practical.tickets', label: 'Bilety', kind: 'text' },
      { key: 'practical.howLong', label: 'Ile czasu', kind: 'text' },
      { key: 'practical.tips', label: 'Wskazówki', kind: 'tags' },
      { key: 'facts', label: 'Ciekawostki', kind: 'tags' },
      { key: 'expenseItemId', label: 'ID wydatku', kind: 'text', derived: true },
    ],
  },
  { key: 'seasonContext', label: 'Kontekst sezonu', kind: 'textarea', group: 'Klimat', rows: 3 },
  { key: 'culture.languageNotes', label: 'Język', kind: 'textarea', group: 'Kultura', rows: 2 },
  { key: 'culture.religion', label: 'Religia', kind: 'textarea', group: 'Kultura', rows: 2 },
  { key: 'culture.artAndArchitecture', label: 'Sztuka i architektura', kind: 'textarea', group: 'Kultura', rows: 3 },
  { key: 'culture.musicAndFilm', label: 'Muzyka i film', kind: 'textarea', group: 'Kultura', rows: 2 },
  { key: 'culture.etiquette', label: 'Etykieta', kind: 'tags', group: 'Kultura' },
  { key: 'culture.customs', label: 'Zwyczaje', kind: 'tags', group: 'Kultura' },
  {
    key: 'events',
    label: 'Wydarzenia i święta',
    kind: 'objectList',
    group: 'Kultura',
    itemTitleKey: 'name',
    addLabel: '+ Dodaj wydarzenie',
    itemFields: [
      { key: 'name', label: 'Nazwa', kind: 'text' },
      { key: 'when', label: 'Kiedy', kind: 'text' },
      { key: 'city', label: 'Miasto', kind: 'text' },
      { key: 'description', label: 'Opis', kind: 'textarea', rows: 3 },
      { key: 'happenedDuringTrip', label: 'Wypadło w trakcie podróży', kind: 'checkbox' },
    ],
  },
  { key: 'context.economy', label: 'Gospodarka', kind: 'textarea', group: 'Kontekst', rows: 3 },
  { key: 'context.dailyLife', label: 'Życie codzienne', kind: 'textarea', group: 'Kontekst', rows: 3 },
  { key: 'context.recentHistory', label: 'Najnowsza historia', kind: 'textarea', group: 'Kontekst', rows: 3 },
  { key: 'practical.currency.code', label: 'Waluta', kind: 'text', group: 'Praktyczne' },
  { key: 'practical.currency.notes', label: 'Uwagi o walucie', kind: 'textarea', group: 'Praktyczne', rows: 2 },
  { key: 'practical.payments', label: 'Płatności', kind: 'textarea', group: 'Praktyczne', rows: 2 },
  { key: 'practical.language', label: 'Język w praktyce', kind: 'textarea', group: 'Praktyczne', rows: 2 },
  { key: 'practical.connectivity', label: 'Internet / SIM', kind: 'textarea', group: 'Praktyczne', rows: 2 },
  { key: 'practical.power.plug', label: 'Gniazdko', kind: 'text', group: 'Praktyczne' },
  { key: 'practical.power.voltage', label: 'Napięcie', kind: 'text', group: 'Praktyczne' },
  { key: 'practical.transportBetweenCities', label: 'Transport między miastami', kind: 'tags', group: 'Praktyczne' },
  { key: 'practical.openingHours', label: 'Godziny otwarcia', kind: 'textarea', group: 'Praktyczne', rows: 2 },
  { key: 'practical.tipping', label: 'Napiwki', kind: 'textarea', group: 'Praktyczne', rows: 2 },
  { key: 'practical.safetyNotes', label: 'Bezpieczeństwo', kind: 'textarea', group: 'Praktyczne', rows: 3 },
  { key: 'practical.healthNotes', label: 'Zdrowie', kind: 'textarea', group: 'Praktyczne', rows: 3 },
  { key: 'practical.timezone', label: 'Strefa czasowa', kind: 'text', group: 'Praktyczne' },
  { key: 'practical.entryRules', label: 'Zasady wjazdu', kind: 'textarea', group: 'Praktyczne', rows: 3 },
  {
    key: 'glossary',
    label: 'Słowniczek',
    kind: 'objectList',
    group: 'Praktyczne',
    itemTitleKey: 'term',
    addLabel: '+ Dodaj pojęcie',
    itemFields: [
      { key: 'term', label: 'Pojęcie', kind: 'text' },
      { key: 'meaning', label: 'Znaczenie', kind: 'textarea', rows: 2 },
    ],
  },
  // Filled from Open-Meteo and from the trip's own numbers — editing them by hand
  // would only desynchronise them from the charts.
  { key: 'climate', label: 'Klimat', kind: 'objectList', derived: true },
  { key: 'coverage', label: 'Zakres podsumowania', kind: 'text', derived: true },
  { key: 'sources', label: 'Źródła', kind: 'objectList', derived: true },
  { key: 'generatedAt', label: 'Wygenerowano', kind: 'text', derived: true },
  { key: 'generatedBy', label: 'Model', kind: 'text', derived: true },
  { key: 'editedAt', label: 'Edytowano', kind: 'text', derived: true },
]

export const SECTION_FIELDS: Record<EntitySection, FieldDef[]> = {
  travel: travelFields,
  accommodation: accommodationFields,
  flight: flightFields,
  carTrip: carTripFields,
  otherTransport: otherTransportFields,
  timeline: timelineFields,
  souvenir: souvenirFields,
  photo: photoFields,
  summary: summaryFields,
}

export function isEntitySection(section: string): section is EntitySection {
  return section in SECTION_FIELDS
}

export function fieldsFor(section: string): FieldDef[] {
  return isEntitySection(section) ? SECTION_FIELDS[section] : []
}

/** Fields a human may edit, honouring `derived` and the entity-dependent `when`. */
export function visibleFieldsFor(section: string, data: Record<string, unknown>): FieldDef[] {
  return fieldsFor(section).filter(f => !f.derived && (!f.when || f.when(data)))
}

const buildLabelIndex = (defs: FieldDef[]): Record<string, string> => {
  const out: Record<string, string> = {}
  const walk = (list: FieldDef[], prefix = '') => {
    for (const def of list) {
      out[prefix + def.key] = def.label
      // Last segment as a fallback so `places.city` still resolves to "Miasto".
      out[def.key.split('.').pop() ?? def.key] ??= def.label
      if (def.itemFields) walk(def.itemFields, `${prefix}${def.key}.`)
    }
  }
  walk(defs)
  return out
}

const labelIndexBySection: Record<string, Record<string, string>> = Object.fromEntries(
  Object.entries(SECTION_FIELDS).map(([section, defs]) => [section, buildLabelIndex(defs)]),
)

const globalLabelIndex = buildLabelIndex(Object.values(SECTION_FIELDS).flat())

/**
 * Polish label for a dotted field path, used by the AI changelog which sees
 * paths (`from.airport`) rather than descriptors. Pass the section so that
 * per-entity wording wins — a flight's `departureTime` is "Czas wylotu", a
 * train's is "Odjazd". Array indices are stripped so `places.3.city` resolves
 * like `places.city`.
 */
export function fieldLabel(path: string, section?: string): string {
  const normalized = path.replace(/\.\d+(?=\.|$)/g, '')
  const last = normalized.split('.').pop() ?? ''
  const scoped = section ? labelIndexBySection[section] : undefined
  return scoped?.[normalized] ?? scoped?.[last] ?? globalLabelIndex[normalized] ?? globalLabelIndex[last] ?? path
}

export const transportTypeOptionLabel = (slug: string) => TRANSPORT_TYPE_LABELS[slug] ?? slug
