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
  /** Free-form JSON (a pending change's data, whose shape depends on its own section). */
  | 'json'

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
  | 'plan'
  | 'planView'
  | 'planDay'
  | 'planItem'
  | 'planBooking'
  | 'document'
  | 'reminder'
  | 'reminderSettings'
  | 'poolItem'
  | 'libraryItem'
  | 'recording'
  | 'recordingNote'
  | 'tripPlan'
  | 'instance'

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
  plan: t('Brudnopis planu'),
  planView: t('Plan: nagłówek i wskazówki'),
  planDay: t('Plan: dzień'),
  planItem: t('Plan: punkt dnia'),
  planBooking: t('Plan: do zarezerwowania'),
  document: t('Dokument'),
  reminder: t('Przypomnienie'),
  reminderSettings: t('Ustawienia przypomnień'),
  poolItem: t('Zmiana do zatwierdzenia'),
  libraryItem: t('Zdjęcie z biblioteki'),
  recording: t('Rejestracja GPS'),
  recordingNote: t('Notatka z rejestracji'),
  tripPlan: t('Wygenerowany plan wyjazdu'),
  instance: t('Ustawienia instancji'),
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
  // trip photos pinned to the stay (ids, set from the photo's metadata, never by this form)
  { key: 'linkedPhotos', label: t('Zdjęcia z pobytu'), kind: 'photos', group: t('Media'), derived: true },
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
  { key: 'photos', label: t('Zdjęcia'), kind: 'photos', group: t('Dodatkowe') },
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
  { key: 'photos', label: t('Zdjęcia'), kind: 'photos', group: t('Dodatkowe') },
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
  { key: 'photos', label: t('Zdjęcia'), kind: 'photos', group: t('Dodatkowe') },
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
  { key: 'endTime', label: t('Do'), kind: 'time', group: t('Podstawowe'), when: isActivity },
  { key: 'address', label: t('Adres'), kind: 'text', group: t('Lokalizacja'), when: isActivity },
  { key: 'paymentMethod', label: t('Metoda płatności'), kind: 'select', options: PAYMENT_METHODS, group: t('Koszt'), when: isActivity },
  { key: 'sharedCost', label: t('Koszt wspólny z transportem'), kind: 'checkbox', group: t('Koszt'), when: isActivity },
  { key: 'photos', label: t('Zdjęcia'), kind: 'photos', group: t('Media') },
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

// ── everything else a person can change by hand ─────────────────────────────
// The option lists below mirror the backend's validators (plan_view_service,
// travel_plan_service, document_service, reminder_service, instance);
// backend/tests/test_ai_app_knowledge.py fails when they drift apart.

const PLAN_BLOCK_TYPES = ['text', 'callout', 'days', 'sheet', 'checklist', 'map', 'divider', 'image']
const PLAN_TONES = ['info', 'tip', 'warn']
const PLAN_PLACE_KINDS = ['city', 'stay', 'sight', 'food', 'transit', 'other']
const PLAN_LEG_MODES = ['train', 'bus', 'car', 'flight', 'ferry', 'walk', 'bike', 'taxi', 'metro', 'other']
const PLAN_ITEM_KINDS = ['transport', 'flight', 'stay', 'sight', 'activity', 'free', 'note']
const PLAN_ITEM_MODES = ['walk', 'train', 'bus', 'ferry', 'metro', 'tram', 'taxi', 'car', 'bike', 'flight', 'other']
const PLAN_ITEM_STATUSES = ['planned', 'done', 'skipped']
const PRICE_BASES = ['person', 'group']
const BOOKING_STATUSES = ['todo', 'done']
const DOCUMENT_KINDS = ['passport', 'id', 'visa', 'driving', 'insurance', 'health', 'vaccination', 'other']
const DOCUMENT_STATUSES = ['have', 'needed']
const REMINDER_STATUSES = ['open', 'done', 'dismissed', 'snoozed']
const REMINDER_KIND_LABELS: Record<string, string> = {
  checkin: t('Odprawa na lot'),
  departure: t('Wylot, odjazd i prom'),
  stay: t('Zameldowanie w noclegu'),
  lodging: t('Noc bez noclegu'),
  ticket: t('Niekupiony bilet z planu'),
  payment: t('Termin płatności'),
  cancellation: t('Koniec darmowego anulowania'),
  document: t('Ważność i załatwienie dokumentu'),
}
const RECORDING_STATUSES = ['recording', 'stopped', 'analyzed', 'applied']
const INSTANCE_LANGUAGES = ['pl', 'en']

const pointFields = (prefix: string, label: string, group?: string): FieldDef[] => [
  { key: `${prefix}.name`, label: `${label}: ${t('nazwa')}`, kind: 'text', group },
  { key: `${prefix}.lat`, label: `${label}: ${t('szerokość')}`, kind: 'number', group },
  { key: `${prefix}.lon`, label: `${label}: ${t('długość')}`, kind: 'number', group },
  { key: `${prefix}.query`, label: `${label}: ${t('zapytanie do mapy')}`, kind: 'text', group },
]

const sourceRefFields = (key: string, label: string): FieldDef[] => [
  { key: `${key}.kind`, label: `${label}: ${t('rodzaj')}`, kind: 'text', derived: true },
  { key: `${key}.id`, label: `${label}: id`, kind: 'text', derived: true },
]

/** `travels.data.plan`: the scratchpad (brudnopis) of free blocks. */
const planFields: FieldDef[] = [
  {
    key: 'blocks',
    label: t('Bloki'),
    kind: 'objectList',
    itemTitleKey: 'title',
    addLabel: t('+ Dodaj blok'),
    itemFields: [
      { key: 'id', label: 'id', kind: 'text' },
      { key: 'type', label: t('Rodzaj bloku'), kind: 'select', options: PLAN_BLOCK_TYPES },
      { key: 'title', label: t('Tytuł'), kind: 'text' },
      { key: 'md', label: t('Treść'), kind: 'markdown', rows: 6 },
      { key: 'tone', label: t('Ton wyróżnienia'), kind: 'select', options: PLAN_TONES },
      {
        key: 'rows',
        label: t('Dni'),
        kind: 'objectList',
        itemTitleKey: 'date',
        addLabel: t('+ Dodaj dzień'),
        itemFields: [
          { key: 'id', label: 'id', kind: 'text' },
          { key: 'date', label: t('Data'), kind: 'text' },
          { key: 'time', label: t('Godzina'), kind: 'text' },
          { key: 'place', label: t('Miejsce'), kind: 'text' },
          { key: 'description', label: t('Opis'), kind: 'textarea', rows: 3 },
        ],
      },
      {
        key: 'items',
        label: t('Lista kontrolna'),
        kind: 'objectList',
        itemTitleKey: 'text',
        addLabel: t('+ Dodaj punkt'),
        itemFields: [
          { key: 'id', label: 'id', kind: 'text' },
          { key: 'text', label: t('Treść'), kind: 'text' },
          { key: 'done', label: t('Zrobione'), kind: 'checkbox' },
          { key: 'due', label: t('Termin'), kind: 'date' },
        ],
      },
      {
        key: 'places',
        label: t('Miejsca na mapie'),
        kind: 'objectList',
        itemTitleKey: 'name',
        addLabel: t('+ Dodaj miejsce'),
        itemFields: [
          { key: 'id', label: 'id', kind: 'text' },
          { key: 'name', label: t('Nazwa'), kind: 'text' },
          { key: 'kind', label: t('Rodzaj'), kind: 'select', options: PLAN_PLACE_KINDS },
          { key: 'lat', label: t('Szerokość'), kind: 'number' },
          { key: 'lon', label: t('Długość'), kind: 'number' },
          { key: 'date', label: t('Data'), kind: 'text' },
          { key: 'nights', label: t('Noce'), kind: 'number' },
          { key: 'address', label: t('Adres'), kind: 'text' },
          { key: 'note', label: t('Notatka'), kind: 'textarea', rows: 2 },
        ],
      },
      {
        key: 'legs',
        label: t('Odcinki'),
        kind: 'objectList',
        itemTitleKey: 'id',
        addLabel: t('+ Dodaj odcinek'),
        itemFields: [
          { key: 'id', label: 'id', kind: 'text' },
          { key: 'from', label: t('Skąd (id miejsca)'), kind: 'text' },
          { key: 'to', label: t('Dokąd (id miejsca)'), kind: 'text' },
          { key: 'date', label: t('Data'), kind: 'text' },
          {
            key: 'options',
            label: t('Warianty transportu'),
            kind: 'objectList',
            itemTitleKey: 'operator',
            addLabel: t('+ Dodaj wariant'),
            itemFields: [
              { key: 'id', label: 'id', kind: 'text' },
              { key: 'mode', label: t('Środek transportu'), kind: 'select', options: PLAN_LEG_MODES },
              { key: 'operator', label: t('Przewoźnik'), kind: 'text' },
              { key: 'depart', label: t('Odjazd'), kind: 'text' },
              { key: 'arrive', label: t('Przyjazd'), kind: 'text' },
              { key: 'duration', label: t('Czas trwania'), kind: 'text' },
              { key: 'price', label: t('Cena'), kind: 'number' },
              { key: 'currency', label: t('Waluta'), kind: 'currency', options: CURRENCIES },
              { key: 'priceBasis', label: t('Cena za'), kind: 'select', options: PRICE_BASES },
              { key: 'link', label: t('Link'), kind: 'text' },
              { key: 'note', label: t('Notatka'), kind: 'textarea', rows: 2 },
              { key: 'chosen', label: t('Wybrany'), kind: 'checkbox' },
              { key: 'estimated', label: t('Cena szacunkowa'), kind: 'checkbox' },
            ],
          },
        ],
      },
      { key: 'people', label: t('Liczba osób'), kind: 'number' },
      { key: 'currency', label: t('Waluta'), kind: 'currency', options: CURRENCIES },
      { key: 'note', label: t('Notatka'), kind: 'textarea', rows: 2 },
      { key: 'layout', label: t('Układ obrazów'), kind: 'select', options: ['grid', 'wide', 'clip'] },
      // Pasted tables and images are edited in the plan editor; a block sent with
      // only its id keeps them untouched.
      { key: 'sheet', label: t('Tabela'), kind: 'json', derived: true },
      { key: 'images', label: t('Obrazy'), kind: 'json', derived: true },
    ],
  },
]

/** `travels.data.planView`: party, overview and tips (days and bookings have their own sections). */
const planViewFields: FieldDef[] = [
  {
    key: 'party',
    label: t('Uczestnicy'),
    kind: 'objectList',
    itemTitleKey: 'name',
    addLabel: t('+ Dodaj osobę'),
    itemFields: [
      { key: 'name', label: t('Imię'), kind: 'text' },
      { key: 'age', label: t('Wiek'), kind: 'number' },
    ],
  },
  { key: 'overview.title', label: t('Tytuł planu'), kind: 'text', group: t('Wstęp') },
  { key: 'overview.lede', label: t('Wstęp'), kind: 'markdown', group: t('Wstęp'), rows: 4 },
  { key: 'overview.highlights', label: t('Najważniejsze punkty'), kind: 'tags', group: t('Wstęp') },
  {
    key: 'tips',
    label: t('Wskazówki'),
    kind: 'objectList',
    itemTitleKey: 'text',
    addLabel: t('+ Dodaj wskazówkę'),
    itemFields: [
      { key: 'tone', label: t('Ton'), kind: 'select', options: PLAN_TONES },
      { key: 'text', label: t('Treść'), kind: 'textarea', rows: 2 },
    ],
  },
]

/** One day module of the plan; its items are `planItem` changes. */
const planDayFields: FieldDef[] = [
  { key: 'date', label: t('Data'), kind: 'date' },
  { key: 'title', label: t('Tytuł dnia'), kind: 'text' },
  { key: 'base', label: t('Baza (gdzie nocujemy)'), kind: 'text' },
  { key: 'summary', label: t('Opis dnia'), kind: 'markdown', rows: 3 },
  { key: 'pace', label: t('Tempo'), kind: 'text' },
  { key: 'weatherNote', label: t('Pogoda'), kind: 'text' },
  { key: 'notes', label: t('Uwagi'), kind: 'tags' },
]

const planItemFields: FieldDef[] = [
  { key: 'date', label: t('Dzień planu'), kind: 'date', group: t('Podstawowe'), placeholder: t('przeniesienie punktu na inny dzień') },
  { key: 'kind', label: t('Rodzaj'), kind: 'select', options: PLAN_ITEM_KINDS, group: t('Podstawowe') },
  { key: 'title', label: t('Tytuł'), kind: 'text', group: t('Podstawowe') },
  { key: 'time', label: t('Od'), kind: 'time', group: t('Podstawowe') },
  { key: 'endTime', label: t('Do'), kind: 'time', group: t('Podstawowe') },
  { key: 'status', label: t('Stan'), kind: 'select', options: PLAN_ITEM_STATUSES, group: t('Podstawowe') },
  { key: 'optional', label: t('Opcjonalny'), kind: 'checkbox', group: t('Podstawowe') },
  ...pointFields('place', t('Miejsce'), t('Miejsce')),
  ...pointFields('from', t('Skąd'), t('Przejazd')),
  ...pointFields('to', t('Dokąd'), t('Przejazd')),
  { key: 'mode', label: t('Środek transportu'), kind: 'select', options: PLAN_ITEM_MODES, group: t('Przejazd') },
  { key: 'operator', label: t('Przewoźnik'), kind: 'text', group: t('Przejazd') },
  { key: 'schedule', label: t('Rozkład'), kind: 'text', group: t('Przejazd') },
  { key: 'duration', label: t('Czas (min)'), kind: 'number', group: t('Przejazd') },
  { key: 'distanceKm', label: t('Odległość (km)'), kind: 'number', group: t('Przejazd') },
  { key: 'price', label: t('Cena'), kind: 'number', group: t('Koszt') },
  { key: 'priceTotal', label: t('Cena łączna'), kind: 'number', group: t('Koszt') },
  { key: 'currency', label: t('Waluta'), kind: 'currency', options: CURRENCIES, group: t('Koszt') },
  { key: 'priceBasis', label: t('Cena za'), kind: 'select', options: PRICE_BASES, group: t('Koszt') },
  { key: 'priceNote', label: t('Uwagi o cenie'), kind: 'text', group: t('Koszt') },
  { key: 'booking.required', label: t('Wymaga rezerwacji'), kind: 'checkbox', group: t('Rezerwacja') },
  { key: 'booking.ref', label: t('Numer rezerwacji'), kind: 'text', group: t('Rezerwacja') },
  { key: 'booking.link', label: t('Link do rezerwacji'), kind: 'text', group: t('Rezerwacja') },
  { key: 'booking.status', label: t('Stan rezerwacji'), kind: 'select', options: BOOKING_STATUSES, group: t('Rezerwacja') },
  { key: 'note', label: t('Notatka'), kind: 'markdown', group: t('Opis'), rows: 3 },
  { key: 'alternatives', label: t('Alternatywy'), kind: 'tags', group: t('Opis') },
  { key: 'path', label: t('Trasa'), kind: 'json', derived: true },
  ...sourceRefFields('source', t('Źródło')),
  ...sourceRefFields('recordRef', t('Powiązany rekord')),
]

const planBookingFields: FieldDef[] = [
  { key: 'title', label: t('Co zarezerwować'), kind: 'text' },
  { key: 'detail', label: t('Szczegóły'), kind: 'textarea', rows: 2 },
  { key: 'forDate', label: t('Dzień wizyty'), kind: 'date' },
  { key: 'buyDaysBefore', label: t('Kupić dni przed wizytą'), kind: 'number', placeholder: t('termin zakupu liczy serwer z dnia wizyty') },
  { key: 'opensDaysBefore', label: t('Sprzedaż otwiera się dni przed wizytą'), kind: 'number' },
  { key: 'due', label: t('Termin zakupu'), kind: 'date', placeholder: t('tylko gdy nie ma dnia wizyty albo liczby dni') },
  { key: 'opens', label: t('Otwarcie sprzedaży'), kind: 'date', derived: true },
  { key: 'status', label: t('Stan'), kind: 'select', options: BOOKING_STATUSES },
  { key: 'ref', label: t('Numer rezerwacji'), kind: 'text' },
  { key: 'link', label: t('Link'), kind: 'text' },
  { key: 'price', label: t('Cena'), kind: 'number' },
  { key: 'currency', label: t('Waluta'), kind: 'currency', options: CURRENCIES },
  { key: 'itemId', label: t('Punkt planu (id)'), kind: 'text' },
  ...sourceRefFields('source', t('Źródło')),
]

const documentFields: FieldDef[] = [
  { key: 'name', label: t('Nazwa'), kind: 'text' },
  { key: 'kind', label: t('Rodzaj'), kind: 'select', options: DOCUMENT_KINDS },
  { key: 'status', label: t('Stan'), kind: 'select', options: DOCUMENT_STATUSES },
  { key: 'holder', label: t('Właściciel'), kind: 'text' },
  { key: 'number', label: t('Numer'), kind: 'text', placeholder: t('AI widzi tylko końcówkę; puste pole zostawia zapisany numer') },
  { key: 'country', label: t('Kraj'), kind: 'text' },
  { key: 'issued', label: t('Wydany'), kind: 'date' },
  { key: 'expires', label: t('Ważny do'), kind: 'date' },
  { key: 'due', label: t('Załatwić do'), kind: 'date' },
  { key: 'shared', label: t('Widoczny dla współpodróżnych'), kind: 'checkbox' },
  { key: 'notes', label: t('Notatki'), kind: 'textarea', rows: 3 },
]

const reminderFields: FieldDef[] = [
  { key: 'status', label: t('Stan'), kind: 'select', options: REMINDER_STATUSES },
  { key: 'until', label: t('Odłożone do'), kind: 'datetime', placeholder: t('tylko dla stanu snoozed') },
  { key: 'title', label: t('Tytuł'), kind: 'text', derived: true },
  { key: 'text', label: t('Treść'), kind: 'text', derived: true },
]

const reminderSettingsFields: FieldDef[] = [
  ...Object.entries(REMINDER_KIND_LABELS).flatMap(([kind, label]): FieldDef[] => [
    { key: `kinds.${kind}.on`, label: `${label}: ${t('włączone')}`, kind: 'checkbox', group: t('Rodzaje') },
    { key: `kinds.${kind}.lead`, label: `${label}: ${t('godzin wcześniej')}`, kind: 'number', group: t('Rodzaje') },
  ]),
  {
    key: 'checkin',
    label: t('Otwarcie odprawy według linii'),
    kind: 'objectList',
    group: t('Odprawa'),
    itemTitleKey: 'airline',
    addLabel: t('+ Dodaj linię'),
    itemFields: [
      { key: 'airline', label: t('Kod linii (IATA)'), kind: 'text' },
      { key: 'hours', label: t('Godzin przed odlotem'), kind: 'number' },
    ],
  },
  { key: 'quiet.on', label: t('Cisza nocna'), kind: 'checkbox', group: t('Cisza nocna') },
  { key: 'quiet.from', label: t('Od'), kind: 'time', group: t('Cisza nocna') },
  { key: 'quiet.to', label: t('Do'), kind: 'time', group: t('Cisza nocna') },
  { key: 'timezone', label: t('Strefa czasowa'), kind: 'text', group: t('Kanały') },
  { key: 'email', label: t('E-mail'), kind: 'checkbox', group: t('Kanały') },
  { key: 'phone', label: t('Telefon'), kind: 'checkbox', group: t('Kanały') },
  // Push addresses carry tokens: changed only on the settings page.
  { key: 'push', label: t('Powiadomienia push'), kind: 'json', derived: true },
]

const poolItemFields: FieldDef[] = [
  { key: 'data', label: t('Dane propozycji'), kind: 'json' },
  { key: 'section', label: t('Rodzaj rekordu'), kind: 'text', derived: true },
  { key: 'action', label: t('Operacja'), kind: 'text', derived: true },
  { key: 'title', label: t('Tytuł'), kind: 'text', derived: true },
]

const libraryItemFields: FieldDef[] = [
  { key: 'travelId', label: t('Podróż (id)'), kind: 'text', placeholder: t('puste: przypisanie według dat') },
  { key: 'favorite', label: t('Ulubione'), kind: 'checkbox' },
  { key: 'hidden', label: t('Ukryte'), kind: 'checkbox' },
  { key: 'location', label: t('Miejsce'), kind: 'text' },
  { key: 'coordinates', label: t('Współrzędne'), kind: 'coordinates' },
]

const recordingFields: FieldDef[] = [
  { key: 'name', label: t('Nazwa'), kind: 'text' },
  { key: 'travelId', label: t('Podróż (id)'), kind: 'text' },
  { key: 'status', label: t('Stan'), kind: 'select', options: RECORDING_STATUSES },
  { key: 'mode', label: t('Tryb'), kind: 'text' },
  { key: 'endedAt', label: t('Koniec'), kind: 'datetime' },
]

const recordingNoteFields: FieldDef[] = [
  { key: 'recordingId', label: t('Rejestracja (id)'), kind: 'text' },
  { key: 'text', label: t('Treść'), kind: 'textarea', rows: 3 },
  { key: 't', label: t('Czas (sekundy od 1970, UTC)'), kind: 'number' },
  { key: 'lat', label: t('Szerokość'), kind: 'number' },
  { key: 'lon', label: t('Długość'), kind: 'number' },
  { key: 'kind', label: t('Rodzaj'), kind: 'select', options: ['voice', 'text'] },
]

const tripPlanFields: FieldDef[] = [
  { key: 'meta.title', label: t('Tytuł'), kind: 'text' },
  { key: 'meta.startDate', label: t('Data rozpoczęcia'), kind: 'date' },
  { key: 'meta.endDate', label: t('Data zakończenia'), kind: 'date' },
  { key: 'itinerary', label: t('Plan dni'), kind: 'json' },
  { key: 'convertedTravelId', label: t('Utworzona podróż'), kind: 'text', derived: true },
]

const instanceFields: FieldDef[] = [
  { key: 'currency', label: t('Waluta główna'), kind: 'text', placeholder: t('trzyliterowy kod, np. PLN') },
  { key: 'timezone', label: t('Strefa czasowa domu'), kind: 'text' },
  { key: 'language', label: t('Język'), kind: 'select', options: INSTANCE_LANGUAGES },
  { key: 'backupDaily', label: t('Codzienna kopia zapasowa'), kind: 'checkbox' },
  { key: 'backupKeep', label: t('Ile kopii trzymać'), kind: 'number' },
  { key: 'updateCheck', label: t('Sprawdzanie aktualizacji'), kind: 'checkbox' },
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
  plan: planFields,
  planView: planViewFields,
  planDay: planDayFields,
  planItem: planItemFields,
  planBooking: planBookingFields,
  document: documentFields,
  reminder: reminderFields,
  reminderSettings: reminderSettingsFields,
  poolItem: poolItemFields,
  libraryItem: libraryItemFields,
  recording: recordingFields,
  recordingNote: recordingNoteFields,
  tripPlan: tripPlanFields,
  instance: instanceFields,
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
