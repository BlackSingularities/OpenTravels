import type { Access, Mode, ModuleId } from '../../api/instance'
import { t } from '../../i18n'

export const MODES: { id: Mode; title: string; text: string }[] = [
  { id: 'solo', title: t('Jedna osoba'), text: t('Jedno konto, bez ekranów zarządzania użytkownikami.') },
  { id: 'household', title: t('Domownicy'), text: t('Wspólne podróże. Kolejne osoby dołączają przez zaproszenie.') },
  { id: 'independent', title: t('Wiele niezależnych osób'), text: t('Każdy ma własne podróże. Nowe konta zatwierdza administrator.') },
]

export const ACCESS: { id: Access; title: string; text: string }[] = [
  { id: 'lan', title: t('Sieć domowa'), text: t('Aplikacja działa tylko w Twojej sieci.') },
  { id: 'vpn', title: t('Przez VPN'), text: t('Z dowolnego miejsca po połączeniu z domem, np. przez WireGuard lub Tailscale.') },
  { id: 'internet', title: t('Z internetu'), text: t('Publiczny adres. Wymaga HTTPS, dłuższego hasła i ma ostrzejszy limit prób logowania.') },
]

export const MODULES: { id: ModuleId; title: string; text: string; setup?: string }[] = [
  { id: 'photo_upload', title: t('Wgrywanie zdjęć'), text: t('Zdjęcia dodawane przez przeglądarkę lub telefon i przechowywane w aplikacji.') },
  { id: 'library', title: t('Biblioteka folderów'), text: t('Zdjęcia z folderów na dysku lub NAS. Aplikacja tylko je czyta, niczego nie zmienia.') },
  { id: 'recorder', title: t('Rejestrator GPS'), text: t('Trasy nagrane telefonem zamieniane na przejazdy i postoje.') },
  { id: 'reminders', title: t('Przypomnienia'), text: t('Odprawa, wyjazdy, płatności, brakujące noclegi i bilety. Każdy wybiera, o czym i gdzie go powiadamiać.') },
  { id: 'documents', title: t('Dokumenty'), text: t('Paszporty, wizy i ubezpieczenia ze skanami, zaszyfrowane na serwerze.') },
  { id: 'mobile', title: t('Aplikacja na telefon'), text: t('Pobieranie i aktualizacja aplikacji na Androida z tego serwera.') },
  { id: 'ai', title: t('Sztuczna inteligencja'), text: t('Plany podróży, edytor, podsumowania i odczyt dokumentów. Wymaga własnego klucza albo modelu lokalnego.'), setup: t('Podaj dostawcę i model w zakładce „Integracje”.') },
  { id: 'inbox', title: t('Rezerwacje z poczty'), text: t('Maile przekazane z tagiem w temacie zamieniane na propozycje zmian. Każdy podłącza swoją skrzynkę w ustawieniach konta. Wymaga sztucznej inteligencji.') },
  { id: 'mail', title: t('Wysyłka poczty'), text: t('Linki aktywacyjne, zmiana hasła i powiadomienia wysyłane z Twojej skrzynki.'), setup: t('Podaj dane serwera w zakładce „Integracje”.') },
]

export const TIMEZONES = [...new Set([...Intl.supportedValuesOf('timeZone'), 'UTC'])]
export const browserTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Warsaw'

export const errorText = (err: unknown, fallback: string): string => {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  return typeof detail === 'string' ? t(detail) : fallback
}

/** Main-currency choices: currencies with a daily NBP quote that people commonly keep accounts in. */
export const CURRENCY_CHOICES = ['PLN', 'EUR', 'USD', 'GBP', 'CHF', 'CZK', 'HUF', 'RON', 'NOK', 'SEK', 'DKK', 'CAD', 'AUD', 'JPY', 'UAH', 'TRY']
