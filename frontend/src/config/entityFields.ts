import {
  CURRENCIES,
  MAIN_CURRENCY,
  ACTIVITY_CATEGORIES,
  PURCHASE_CATEGORIES,
  PAYMENT_METHODS,
  CANONICAL_TRANSPORT_TYPES,
  TRANSPORT_TYPE_LABELS,
  transportTypeLabel,
  ATTRACTION_SUBCATEGORY_LABELS,
} from './constants'
import { t } from '../i18n'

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
  travel: t('Podróż'),
  accommodation: t('Nocleg'),
  flight: t('Lot'),
  carTrip: t('Przejazd samochodem'),
  otherTransport: t('Transport'),
  timeline: t('Aktywność'),
  souvenir: t('Zakup'),
  photo: t('Zdjęcie'),
  summary: t('Podsumowanie'),
}

const CHECK_IN_TYPES = ['Recepcja', 'Samodzielne', 'Skrytka na klucz', 'Keypad', 'Inne']
const FLIGHT_CLASSES = ['Economy', 'Premium Economy', 'Business', 'First']
const TRANSPORT_TYPES = [...CANONICAL_TRANSPORT_TYPES]

const isActivity = (d: Record<string, unknown>) => d.kind !== 'purchase'
const isPurchase = (d: Record<string, unknown>) => d.kind === 'purchase'

const travelFields: FieldDef[] = [
  { key: 'name', label: t('Nazwa podróży'), kind: 'text', group: t('Podstawowe') },
  { key: 'description', label: t('Opis'), kind: 'markdown', group: t('Podstawowe'), rows: 5 },
  { key: 'startDate', label: t('Data rozpoczęcia'), kind: 'date', group: t('Podstawowe') },
  { key: 'endDate', label: t('Data zakończenia'), kind: 'date', group: t('Podstawowe') },
  { key: 'countries', label: t('Kraje'), kind: 'tags', group: t('Zakres') },
  { key: 'participants', label: t('Uczestnicy'), kind: 'tags', group: t('Zakres') },
  {
    key: 'visitedCities',
    label: t('Odwiedzone miasta'),
    kind: 'objectList',
    group: t('Zakres'),
    itemTitleKey: 'city',
    addLabel: t('+ Dodaj miasto'),
    itemFields: [
      { key: 'country', label: t('Kraj'), kind: 'text' },
      { key: 'city', label: t('Miasto'), kind: 'text' },
      { key: 'dates', label: t('Daty'), kind: 'tags', placeholder: 'RRRR-MM-DD' },
    ],
  },
  { key: 'coverImage', label: t('Zdjęcie okładkowe'), kind: 'photos', group: t('Media') },
  { key: 'coverThumbnail', label: t('Miniaturka okładki'), kind: 'text', derived: true },
  { key: 'tags', label: t('Tagi'), kind: 'tags', derived: true },
]

/** What the confirmation says besides the price; the reminders read these. */
const bookingFields: FieldDef[] = [
  { key: 'bookingRef', label: t('Numer rezerwacji'), kind: 'text', group: t('Rezerwacja') },
  { key: 'paymentDue', label: t('Termin płatności'), kind: 'date', group: t('Rezerwacja') },
  { key: 'amountDue', label: t('Kwota do zapłaty'), kind: 'number', group: t('Rezerwacja') },
  { key: 'freeCancelUntil', label: t('Darmowe anulowanie do'), kind: 'datetime', group: t('Rezerwacja') },
]

const accommodationFields: FieldDef[] = [
  { key: 'name', label: t('Nazwa obiektu'), kind: 'text', group: t('Podstawowe') },
  { key: 'city', label: t('Miasto'), kind: 'text', group: t('Podstawowe') },
  { key: 'address', label: t('Adres'), kind: 'text', group: t('Lokalizacja') },
  { key: 'coordinates', label: t('Współrzędne'), kind: 'coordinates', group: t('Lokalizacja') },
  { key: 'checkIn', label: t('Zameldowanie (rezerwacja)'), kind: 'datetime', group: t('Pobyt') },
  { key: 'checkOut', label: t('Wymeldowanie (rezerwacja)'), kind: 'datetime', group: t('Pobyt') },
  { key: 'actualCheckIn', label: t('Rzeczywiste zameldowanie'), kind: 'datetime', group: t('Pobyt'), placeholder: t('jeśli inne niż rezerwacja') },
  { key: 'actualCheckOut', label: t('Rzeczywiste wymeldowanie'), kind: 'datetime', group: t('Pobyt'), placeholder: t('jeśli inne niż rezerwacja') },
  { key: 'checkInType', label: t('Sposób zameldowania'), kind: 'select', options: CHECK_IN_TYPES, group: t('Pobyt') },
  { key: 'beds', label: t('Liczba łóżek'), kind: 'text', group: t('Pobyt') },
  { key: 'floor', label: t('Piętro'), kind: 'text', group: t('Pobyt') },
  { key: 'price', label: t('Cena'), kind: 'number', group: t('Koszt') },
  { key: 'currency', label: t('Waluta'), kind: 'select', options: CURRENCIES, group: t('Koszt') },
  ...bookingFields,
  { key: 'provider', label: t('Usługodawca'), kind: 'text', group: t('Rezerwacja') },
  { key: 'offerlink', label: t('Link do oferty'), kind: 'text', group: t('Rezerwacja') },
  { key: 'wifi', label: 'WiFi', kind: 'checkbox', group: t('Udogodnienia') },
  { key: 'kitchen', label: t('Kuchnia'), kind: 'checkbox', group: t('Udogodnienia') },
  { key: 'airConditioning', label: t('Klimatyzacja'), kind: 'checkbox', group: t('Udogodnienia') },
  { key: 'washingMachine', label: t('Pralka'), kind: 'checkbox', group: t('Udogodnienia') },
  { key: 'elevator', label: t('Winda'), kind: 'checkbox', group: t('Udogodnienia') },
  { key: 'balcony', label: t('Balkon'), kind: 'checkbox', group: t('Udogodnienia') },
  { key: 'photos', label: t('Zdjęcia'), kind: 'photos', group: t('Media') },
  { key: 'notes', label: t('Notatki'), kind: 'textarea', group: t('Media'), rows: 3 },
  { key: 'timezone', label: t('Strefa czasowa'), kind: 'text', derived: true },
  { key: 'pricePln', label: t('Cena w {currency}', { currency: MAIN_CURRENCY }), kind: 'number', derived: true },
  { key: 'currencyConversion', label: t('Zapisany kurs waluty'), kind: 'text', derived: true },
  { key: 'country', label: t('Kraj'), kind: 'text', derived: true },
]

const flightFields: FieldDef[] = [
  { key: 'from.city', label: t('Miasto wylotu'), kind: 'text', group: t('Wylot') },
  { key: 'from.airport', label: t('Lotnisko wylotu (IATA)'), kind: 'text', group: t('Wylot'), placeholder: 'WAW' },
  { key: 'from.country', label: t('Kraj wylotu'), kind: 'text', group: t('Wylot') },
  { key: 'from.coordinates', label: t('Współrzędne wylotu'), kind: 'coordinates', group: t('Wylot') },
  { key: 'departureTime', label: t('Czas wylotu'), kind: 'datetime', group: t('Wylot') },
  { key: 'to.city', label: t('Miasto przylotu'), kind: 'text', group: t('Przylot') },
  { key: 'to.airport', label: t('Lotnisko przylotu (IATA)'), kind: 'text', group: t('Przylot'), placeholder: 'CDG' },
  { key: 'to.country', label: t('Kraj przylotu'), kind: 'text', group: t('Przylot') },
  { key: 'to.coordinates', label: t('Współrzędne przylotu'), kind: 'coordinates', group: t('Przylot') },
  { key: 'arrivalTime', label: t('Czas przylotu'), kind: 'datetime', group: t('Przylot') },
  { key: 'flightNumber', label: t('Numer lotu'), kind: 'text', group: t('Lot') },
  { key: 'callsign', label: t('Znak wywoławczy'), kind: 'text', group: t('Lot') },
  { key: 'airline', label: t('Linia lotnicza'), kind: 'text', group: t('Lot') },
  { key: 'aircraft', label: t('Typ samolotu'), kind: 'text', group: t('Lot') },
  { key: 'registration', label: t('Rejestracja'), kind: 'text', group: t('Lot') },
  { key: 'seatNumber', label: t('Miejsce'), kind: 'text', group: t('Lot') },
  { key: 'class', label: t('Klasa'), kind: 'select', options: FLIGHT_CLASSES, group: t('Lot') },
  { key: 'price', label: t('Cena'), kind: 'number', group: t('Koszt') },
  { key: 'currency', label: t('Waluta'), kind: 'select', options: CURRENCIES, group: t('Koszt') },
  ...bookingFields,
  { key: 'checkInOpens', label: t('Otwarcie odprawy'), kind: 'datetime', group: t('Rezerwacja') },
  { key: 'notes', label: t('Notatki'), kind: 'textarea', group: t('Dodatkowe'), rows: 3 },
  { key: 'ticketUrls', label: t('Bilety'), kind: 'attachments', group: t('Dodatkowe') },
  { key: 'from.timezone', label: t('Strefa czasowa wylotu'), kind: 'text', derived: true },
  { key: 'to.timezone', label: t('Strefa czasowa przylotu'), kind: 'text', derived: true },
  { key: 'duration', label: t('Czas trwania (min)'), kind: 'number', derived: true },
  { key: 'distance', label: t('Dystans (km)'), kind: 'number', derived: true },
  { key: 'pricePln', label: t('Cena w {currency}', { currency: MAIN_CURRENCY }), kind: 'number', derived: true },
  { key: 'currencyConversion', label: t('Zapisany kurs waluty'), kind: 'text', derived: true },
  { key: 'gpxUrl', label: t('Ślad GPX'), kind: 'text', derived: true },
  { key: 'gpxStats', label: t('Statystyki GPX'), kind: 'text', derived: true },
  { key: 'csvFile', label: t('Plik FR24'), kind: 'text', derived: true },
]

const carTripFields: FieldDef[] = [
  { key: 'from', label: t('Skąd'), kind: 'text', group: t('Trasa') },
  { key: 'fromCoordinates', label: t('Współrzędne startu'), kind: 'coordinates', group: t('Trasa') },
  { key: 'to', label: t('Dokąd'), kind: 'text', group: t('Trasa') },
  { key: 'toCoordinates', label: t('Współrzędne celu'), kind: 'coordinates', group: t('Trasa') },
  { key: 'date', label: t('Data wyjazdu'), kind: 'date', group: t('Czas') },
  { key: 'departureTime', label: t('Godzina wyjazdu'), kind: 'time', group: t('Czas') },
  { key: 'arrivalDate', label: t('Data przyjazdu'), kind: 'date', group: t('Czas') },
  { key: 'arrivalTime', label: t('Godzina przyjazdu'), kind: 'time', group: t('Czas') },
  { key: 'vehicle', label: t('Pojazd'), kind: 'text', group: t('Pojazd') },
  { key: 'owner', label: t('Właściciel'), kind: 'text', group: t('Pojazd') },
  { key: 'driver', label: t('Kierowca'), kind: 'text', group: t('Pojazd') },
  { key: 'distance', label: t('Dystans (km)'), kind: 'number', group: t('Koszt') },
  { key: 'tripCost', label: t('Koszt przejazdu'), kind: 'number', group: t('Koszt') },
  { key: 'tripCurrency', label: t('Waluta przejazdu'), kind: 'select', options: CURRENCIES, group: t('Koszt') },
  { key: 'fuelCost', label: t('Koszt paliwa'), kind: 'number', group: t('Koszt') },
  { key: 'fuelCurrency', label: t('Waluta paliwa'), kind: 'select', options: CURRENCIES, group: t('Koszt') },
  ...bookingFields,
  { key: 'notes', label: t('Notatki'), kind: 'textarea', group: t('Dodatkowe'), rows: 3 },
  { key: 'ticketUrls', label: t('Dokumenty'), kind: 'attachments', group: t('Dodatkowe') },
  { key: 'gpxUrl', label: t('Ślad GPX'), kind: 'text', derived: true },
  { key: 'gpxStats', label: t('Statystyki GPX'), kind: 'text', derived: true },
  { key: 'pricePln', label: t('Koszt w {currency}', { currency: MAIN_CURRENCY }), kind: 'number', derived: true },
  { key: 'currencyConversions', label: t('Zapisane kursy kosztów'), kind: 'text', derived: true },
]

const otherTransportFields: FieldDef[] = [
  { key: 'type', label: t('Rodzaj'), kind: 'select', options: TRANSPORT_TYPES, group: t('Trasa') },
  { key: 'operator', label: t('Przewoźnik'), kind: 'text', group: t('Trasa') },
  { key: 'from', label: t('Skąd'), kind: 'text', group: t('Trasa') },
  { key: 'fromCoordinates', label: t('Współrzędne startu'), kind: 'coordinates', group: t('Trasa') },
  { key: 'to', label: t('Dokąd'), kind: 'text', group: t('Trasa') },
  { key: 'toCoordinates', label: t('Współrzędne celu'), kind: 'coordinates', group: t('Trasa') },
  { key: 'departureTime', label: t('Odjazd'), kind: 'datetime', group: t('Czas') },
  { key: 'arrivalTime', label: t('Przyjazd'), kind: 'datetime', group: t('Czas') },
  { key: 'distance', label: t('Dystans (km)'), kind: 'number', group: t('Koszt') },
  { key: 'price', label: t('Cena'), kind: 'number', group: t('Koszt') },
  { key: 'currency', label: t('Waluta'), kind: 'select', options: CURRENCIES, group: t('Koszt') },
  ...bookingFields,
  { key: 'notes', label: t('Notatki'), kind: 'textarea', group: t('Dodatkowe'), rows: 3 },
  { key: 'ticketUrls', label: t('Bilety'), kind: 'attachments', group: t('Dodatkowe') },
  { key: 'timezone', label: t('Strefa czasowa'), kind: 'text', derived: true },
  { key: 'duration', label: t('Czas trwania (min)'), kind: 'number', derived: true },
  { key: 'pricePln', label: t('Cena w {currency}', { currency: MAIN_CURRENCY }), kind: 'number', derived: true },
  { key: 'currencyConversion', label: t('Zapisany kurs waluty'), kind: 'text', derived: true },
  { key: 'gpxUrl', label: t('Ślad GPX'), kind: 'text', derived: true },
  { key: 'gpxStats', label: t('Statystyki GPX'), kind: 'text', derived: true },
  { key: 'linkedAttractionPrice', label: t('Cena powiązanej aktywności'), kind: 'number', derived: true },
  { key: 'linkedAttractionCurrency', label: t('Waluta powiązanej aktywności'), kind: 'text', derived: true },
  { key: 'linkedAttractionName', label: t('Nazwa powiązanej aktywności'), kind: 'text', derived: true },
]

/**
 * Activities and purchases share one table (`expenses`, `data.kind`). The AI
 * contract splits them into two sections, so both descriptor lists start from
 * the shared fields and add their own — `when` keeps the other kind's fields
 * out of the form.
 */
const expenseCommonFields = (kind: 'activity' | 'purchase'): FieldDef[] => [
  { key: 'name', label: t('Nazwa'), kind: 'text', group: t('Podstawowe') },
  { key: 'date', label: t('Data'), kind: 'date', group: t('Podstawowe') },
  { key: 'time', label: t('Godzina'), kind: 'time', group: t('Podstawowe') },
  {
    key: 'category',
    label: t('Kategoria'),
    kind: 'select',
    options: kind === 'activity' ? ACTIVITY_CATEGORIES : PURCHASE_CATEGORIES,
    group: t('Podstawowe'),
  },
  { key: 'location', label: t('Lokalizacja'), kind: 'text', group: t('Lokalizacja') },
  { key: 'coordinates', label: t('Współrzędne'), kind: 'coordinates', group: t('Lokalizacja') },
  { key: 'price', label: t('Cena'), kind: 'number', group: t('Koszt') },
  { key: 'currency', label: t('Waluta'), kind: 'select', options: CURRENCIES, group: t('Koszt') },
  { key: 'notes', label: t('Notatki'), kind: 'textarea', group: t('Dodatkowe'), rows: 3 },
  { key: 'attachments', label: t('Załączniki'), kind: 'attachments', group: t('Dodatkowe') },
  { key: 'pricePln', label: t('Cena w {currency}', { currency: MAIN_CURRENCY }), kind: 'number', derived: true },
  { key: 'currencyConversion', label: t('Zapisany kurs waluty'), kind: 'text', derived: true },
  { key: 'thumbnailPath', label: t('Miniaturka'), kind: 'text', derived: true },
  { key: 'kind', label: t('Rodzaj wpisu'), kind: 'text', derived: true },
]

const timelineFields: FieldDef[] = [
  ...expenseCommonFields('activity'),
  { key: 'description', label: t('Opis'), kind: 'markdown', group: t('Podstawowe'), rows: 4 },
  {
    key: 'subcategory',
    label: t('Podkategoria'),
    kind: 'select',
    options: Object.values(ATTRACTION_SUBCATEGORY_LABELS),
    group: t('Podstawowe'),
    when: isActivity,
  },
  { key: 'address', label: t('Adres'), kind: 'text', group: t('Lokalizacja'), when: isActivity },
  { key: 'paymentMethod', label: t('Metoda płatności'), kind: 'select', options: PAYMENT_METHODS, group: t('Koszt'), when: isActivity },
  { key: 'sharedCost', label: t('Koszt wspólny z transportem'), kind: 'checkbox', group: t('Koszt'), when: isActivity },
  { key: 'photos', label: t('Zdjęcia'), kind: 'photos', group: t('Media'), when: isActivity },
  { key: 'linkedTransports', label: t('Powiązane transporty'), kind: 'objectList', derived: true },
]

const souvenirFields: FieldDef[] = [
  ...expenseCommonFields('purchase'),
  { key: 'description', label: t('Opis'), kind: 'markdown', group: t('Podstawowe'), rows: 4 },
  { key: 'country', label: t('Kraj'), kind: 'text', group: t('Lokalizacja'), when: isPurchase },
  { key: 'shop', label: t('Sklep'), kind: 'text', group: t('Zakup'), when: isPurchase },
  { key: 'recipient', label: t('Dla kogo'), kind: 'text', group: t('Zakup'), when: isPurchase },
  { key: 'tags', label: t('Tagi'), kind: 'tags', group: t('Zakup'), when: isPurchase },
  { key: 'imagePath', label: t('Zdjęcie'), kind: 'photos', group: t('Media'), when: isPurchase },
  { key: 'model3dPath', label: 'Model 3D', kind: 'text', derived: true },
]

const photoFields: FieldDef[] = [
  { key: 'description', label: t('Opis'), kind: 'textarea', group: t('Podstawowe'), rows: 3 },
  { key: 'date', label: t('Data'), kind: 'date', group: t('Podstawowe') },
  { key: 'time', label: t('Godzina'), kind: 'time', group: t('Podstawowe') },
  { key: 'location', label: t('Lokalizacja'), kind: 'text', group: t('Lokalizacja') },
  { key: 'coordinates', label: t('Współrzędne'), kind: 'coordinates', group: t('Lokalizacja') },
  { key: 'tags', label: t('Tagi'), kind: 'tags', group: t('Opis') },
  { key: 'people', label: t('Osoby'), kind: 'tags', group: t('Opis') },
  { key: 'camera', label: t('Aparat'), kind: 'text', group: 'EXIF' },
  { key: 'lens', label: t('Obiektyw'), kind: 'text', group: 'EXIF' },
  { key: 'focalLength', label: t('Ogniskowa'), kind: 'text', group: 'EXIF' },
  { key: 'aperture', label: t('Przysłona'), kind: 'text', group: 'EXIF' },
  { key: 'shutterSpeed', label: t('Czas naświetlania'), kind: 'text', group: 'EXIF' },
  { key: 'iso', label: 'ISO', kind: 'number', group: 'EXIF' },
  { key: 'filename', label: t('Nazwa pliku'), kind: 'text', derived: true },
  { key: 'imagePath', label: t('Ścieżka zdjęcia'), kind: 'text', derived: true },
  { key: 'thumbnailPath', label: t('Miniaturka'), kind: 'text', derived: true },
  { key: 'url', label: 'URL', kind: 'text', derived: true },
  { key: 'timezone', label: t('Strefa czasowa'), kind: 'text', derived: true },
]

/**
 * "Podsumowanie" — factual write-up of the trip and the places it went through.
 *
 * Deliberately free of ratings and personal impressions: the tab exists to hold
 * information one could read before visiting, generated from real sources and
 * then corrected by hand.
 */
const summaryFields: FieldDef[] = [
  { key: 'headline', label: t('Tytuł'), kind: 'text', group: t('Wprowadzenie') },
  { key: 'lead', label: t('Zdanie wprowadzające'), kind: 'textarea', group: t('Wprowadzenie'), rows: 2 },
  { key: 'narrative', label: t('Przebieg podróży'), kind: 'markdown', group: t('Wprowadzenie'), rows: 10 },
  {
    key: 'phases',
    label: t('Etapy wyjazdu'),
    kind: 'objectList',
    group: t('Wprowadzenie'),
    itemTitleKey: 'label',
    addLabel: t('+ Dodaj etap'),
    itemFields: [
      { key: 'label', label: t('Nazwa etapu'), kind: 'text' },
      { key: 'dateFrom', label: 'Od', kind: 'date' },
      { key: 'dateTo', label: 'Do', kind: 'date' },
      { key: 'description', label: t('Opis'), kind: 'textarea', rows: 3 },
    ],
  },
  {
    key: 'route',
    label: t('Trasa'),
    kind: 'objectList',
    group: t('Trasa'),
    itemTitleKey: 'city',
    addLabel: t('+ Dodaj etap trasy'),
    itemFields: [
      { key: 'city', label: t('Miasto'), kind: 'text' },
      { key: 'country', label: t('Kraj'), kind: 'text' },
      { key: 'arrival', label: t('Przyjazd'), kind: 'date' },
      { key: 'departure', label: t('Wyjazd'), kind: 'date' },
      { key: 'nights', label: t('Nocy'), kind: 'number' },
      { key: 'transportIn', label: t('Czym dotarliśmy'), kind: 'text' },
      { key: 'whatWasDone', label: t('Co robiliśmy'), kind: 'tags' },
    ],
  },
  {
    key: 'places',
    label: t('Miejscowości'),
    kind: 'objectList',
    group: t('Miejscowości'),
    itemTitleKey: 'city',
    addLabel: t('+ Dodaj miejscowość'),
    itemFields: [
      { key: 'city', label: t('Miasto'), kind: 'text' },
      { key: 'country', label: t('Kraj'), kind: 'text' },
      { key: 'region', label: t('Region'), kind: 'text' },
      { key: 'coordinates', label: t('Współrzędne'), kind: 'coordinates' },
      { key: 'intro', label: t('Czym jest to miasto'), kind: 'textarea', rows: 4 },
      { key: 'history', label: t('Historia'), kind: 'textarea', rows: 5 },
      { key: 'layout', label: t('Układ miasta i dzielnice'), kind: 'textarea', rows: 4 },
      { key: 'rhythm', label: t('Rytm miasta'), kind: 'textarea', rows: 3 },
      { key: 'gettingAround', label: t('Poruszanie się'), kind: 'textarea', rows: 3 },
      {
        key: 'landmarks',
        label: t('Obiekty'),
        kind: 'objectList',
        itemTitleKey: 'name',
        addLabel: t('+ Dodaj obiekt'),
        itemFields: [
          { key: 'name', label: t('Nazwa'), kind: 'text' },
          { key: 'type', label: t('Typ'), kind: 'text' },
          { key: 'whatItIs', label: t('Czym jest'), kind: 'textarea', rows: 3 },
          { key: 'builtWhen', label: t('Kiedy powstał'), kind: 'text' },
          { key: 'whyItMatters', label: t('Dlaczego istotny'), kind: 'textarea', rows: 3 },
          { key: 'visitedByUs', label: t('Odwiedzony przez nas'), kind: 'checkbox' },
        ],
      },
      {
        key: 'localFood',
        label: t('Kuchnia lokalna'),
        kind: 'objectList',
        itemTitleKey: 'dish',
        addLabel: t('+ Dodaj potrawę'),
        itemFields: [
          { key: 'dish', label: t('Potrawa'), kind: 'text' },
          { key: 'description', label: t('Opis'), kind: 'textarea', rows: 2 },
          { key: 'whereFrom', label: t('Skąd pochodzi'), kind: 'text' },
        ],
      },
      {
        key: 'nearby',
        label: t('W okolicy'),
        kind: 'objectList',
        itemTitleKey: 'name',
        addLabel: t('+ Dodaj miejsce'),
        itemFields: [
          { key: 'name', label: t('Nazwa'), kind: 'text' },
          { key: 'distanceKm', label: t('Odległość (km)'), kind: 'number' },
          { key: 'whatItIs', label: t('Czym jest'), kind: 'textarea', rows: 2 },
        ],
      },
      { key: 'facts', label: t('Ciekawostki'), kind: 'tags' },
    ],
  },
  {
    key: 'attractions',
    label: t('Odwiedzone obiekty'),
    kind: 'objectList',
    group: t('Odwiedzone obiekty'),
    itemTitleKey: 'name',
    addLabel: t('+ Dodaj obiekt'),
    itemFields: [
      { key: 'name', label: t('Nazwa'), kind: 'text' },
      { key: 'city', label: t('Miasto'), kind: 'text' },
      { key: 'whatItIs', label: t('Czym jest'), kind: 'textarea', rows: 3 },
      { key: 'history', label: t('Historia'), kind: 'textarea', rows: 4 },
      { key: 'whatToSee', label: t('Co zobaczyć'), kind: 'tags' },
      { key: 'practical.opening', label: t('Godziny otwarcia'), kind: 'text' },
      { key: 'practical.tickets', label: t('Bilety'), kind: 'text' },
      { key: 'practical.howLong', label: t('Ile czasu'), kind: 'text' },
      { key: 'practical.tips', label: t('Wskazówki'), kind: 'tags' },
      { key: 'facts', label: t('Ciekawostki'), kind: 'tags' },
      { key: 'expenseItemId', label: t('ID wydatku'), kind: 'text', derived: true },
    ],
  },
  { key: 'seasonContext', label: t('Kontekst sezonu'), kind: 'textarea', group: t('Klimat'), rows: 3 },
  { key: 'culture.languageNotes', label: t('Język'), kind: 'textarea', group: t('Kultura'), rows: 2 },
  { key: 'culture.religion', label: t('Religia'), kind: 'textarea', group: t('Kultura'), rows: 2 },
  { key: 'culture.artAndArchitecture', label: t('Sztuka i architektura'), kind: 'textarea', group: t('Kultura'), rows: 3 },
  { key: 'culture.musicAndFilm', label: t('Muzyka i film'), kind: 'textarea', group: t('Kultura'), rows: 2 },
  { key: 'culture.etiquette', label: t('Etykieta'), kind: 'tags', group: t('Kultura') },
  { key: 'culture.customs', label: t('Zwyczaje'), kind: 'tags', group: t('Kultura') },
  {
    key: 'events',
    label: t('Wydarzenia i święta'),
    kind: 'objectList',
    group: t('Kultura'),
    itemTitleKey: 'name',
    addLabel: t('+ Dodaj wydarzenie'),
    itemFields: [
      { key: 'name', label: t('Nazwa'), kind: 'text' },
      { key: 'when', label: t('Kiedy'), kind: 'text' },
      { key: 'city', label: t('Miasto'), kind: 'text' },
      { key: 'description', label: t('Opis'), kind: 'textarea', rows: 3 },
      { key: 'happenedDuringTrip', label: t('Wypadło w trakcie podróży'), kind: 'checkbox' },
    ],
  },
  { key: 'context.economy', label: t('Gospodarka'), kind: 'textarea', group: t('Kontekst'), rows: 3 },
  { key: 'context.dailyLife', label: t('Życie codzienne'), kind: 'textarea', group: t('Kontekst'), rows: 3 },
  { key: 'context.recentHistory', label: t('Najnowsza historia'), kind: 'textarea', group: t('Kontekst'), rows: 3 },
  { key: 'practical.currency.code', label: t('Waluta'), kind: 'text', group: t('Praktyczne') },
  { key: 'practical.currency.notes', label: t('Uwagi o walucie'), kind: 'textarea', group: t('Praktyczne'), rows: 2 },
  { key: 'practical.payments', label: t('Płatności'), kind: 'textarea', group: t('Praktyczne'), rows: 2 },
  { key: 'practical.language', label: t('Język w praktyce'), kind: 'textarea', group: t('Praktyczne'), rows: 2 },
  { key: 'practical.connectivity', label: t('Internet / SIM'), kind: 'textarea', group: t('Praktyczne'), rows: 2 },
  { key: 'practical.power.plug', label: t('Gniazdko'), kind: 'text', group: t('Praktyczne') },
  { key: 'practical.power.voltage', label: t('Napięcie'), kind: 'text', group: t('Praktyczne') },
  { key: 'practical.transportBetweenCities', label: t('Transport między miastami'), kind: 'tags', group: t('Praktyczne') },
  { key: 'practical.openingHours', label: t('Godziny otwarcia'), kind: 'textarea', group: t('Praktyczne'), rows: 2 },
  { key: 'practical.tipping', label: t('Napiwki'), kind: 'textarea', group: t('Praktyczne'), rows: 2 },
  { key: 'practical.safetyNotes', label: t('Bezpieczeństwo'), kind: 'textarea', group: t('Praktyczne'), rows: 3 },
  { key: 'practical.healthNotes', label: t('Zdrowie'), kind: 'textarea', group: t('Praktyczne'), rows: 3 },
  { key: 'practical.timezone', label: t('Strefa czasowa'), kind: 'text', group: t('Praktyczne') },
  { key: 'practical.entryRules', label: t('Zasady wjazdu'), kind: 'textarea', group: t('Praktyczne'), rows: 3 },
  {
    key: 'glossary',
    label: t('Słowniczek'),
    kind: 'objectList',
    group: t('Praktyczne'),
    itemTitleKey: 'term',
    addLabel: t('+ Dodaj pojęcie'),
    itemFields: [
      { key: 'term', label: t('Pojęcie'), kind: 'text' },
      { key: 'meaning', label: t('Znaczenie'), kind: 'textarea', rows: 2 },
    ],
  },
  // Filled from Open-Meteo and from the trip's own numbers — editing them by hand
  // would only desynchronise them from the charts.
  { key: 'climate', label: t('Klimat'), kind: 'objectList', derived: true },
  { key: 'coverage', label: t('Zakres podsumowania'), kind: 'text', derived: true },
  { key: 'sources', label: t('Źródła'), kind: 'objectList', derived: true },
  { key: 'generatedAt', label: t('Wygenerowano'), kind: 'text', derived: true },
  { key: 'generatedBy', label: 'Model', kind: 'text', derived: true },
  { key: 'editedAt', label: t('Edytowano'), kind: 'text', derived: true },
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

/**
 * How a stored value of a choice field reads on screen: transport types are
 * slugs (also old Polish ones), the other lists hold Polish words that `t()`
 * translates. Anything else is returned as it is.
 */
export function fieldValueLabel(path: string, section: string | undefined, value: string): string {
  const key = path.replace(/\.\d+(?=\.|$)/g, '')
  const def = fieldsFor(section ?? '').find(f => f.key === key)
  if (!def || def.kind !== 'select') return value
  return def.key === 'type' && section === 'otherTransport' ? transportTypeLabel(value) : t(value)
}
