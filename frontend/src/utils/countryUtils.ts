import { countryCode } from './countryFlags'

export const CONTINENT_MAP: Record<string, string> = {
  'pl': 'Europa', 'de': 'Europa', 'fr': 'Europa', 'it': 'Europa', 'es': 'Europa',
  'hr': 'Europa', 'cz': 'Europa', 'at': 'Europa', 'hu': 'Europa', 'sk': 'Europa',
  'si': 'Europa', 'gr': 'Europa', 'pt': 'Europa', 'nl': 'Europa', 'be': 'Europa',
  'ch': 'Europa', 'dk': 'Europa', 'se': 'Europa', 'no': 'Europa', 'fi': 'Europa',
  'is': 'Europa', 'gb': 'Europa', 'ie': 'Europa', 'bg': 'Europa', 'ro': 'Europa',
  'rs': 'Europa', 'ba': 'Europa', 'me': 'Europa', 'al': 'Europa', 'mk': 'Europa',
  'xk': 'Europa', 'lt': 'Europa', 'lv': 'Europa', 'ee': 'Europa', 'ua': 'Europa',
  'by': 'Europa', 'ru': 'Europa', 'lu': 'Europa', 'mt': 'Europa', 'cy': 'Europa',
  'md': 'Europa',
  'tr': 'Azja', 'jp': 'Azja', 'cn': 'Azja', 'th': 'Azja', 'vn': 'Azja',
  'id': 'Azja', 'my': 'Azja', 'sg': 'Azja', 'in': 'Azja', 'kh': 'Azja',
  'la': 'Azja', 'mm': 'Azja', 'ph': 'Azja', 'kr': 'Azja', 'tw': 'Azja',
  'hk': 'Azja', 'ae': 'Azja', 'qa': 'Azja', 'il': 'Azja', 'jo': 'Azja',
  'ge': 'Azja', 'am': 'Azja', 'az': 'Azja', 'kz': 'Azja', 'uz': 'Azja',
  'lk': 'Azja', 'np': 'Azja', 'bd': 'Azja', 'pk': 'Azja', 'ir': 'Azja',
  'iq': 'Azja', 'sa': 'Azja', 'kw': 'Azja', 'om': 'Azja', 'bh': 'Azja',
  'us': 'Ameryka Północna', 'ca': 'Ameryka Północna', 'mx': 'Ameryka Północna',
  'cu': 'Ameryka Północna', 'do': 'Ameryka Północna', 'cr': 'Ameryka Północna',
  'pa': 'Ameryka Północna',
  'br': 'Ameryka Południowa', 'ar': 'Ameryka Południowa', 'pe': 'Ameryka Południowa',
  'cl': 'Ameryka Południowa', 'co': 'Ameryka Południowa',
  'ma': 'Afryka', 'eg': 'Afryka', 'ke': 'Afryka', 'za': 'Afryka', 'gh': 'Afryka',
  'ng': 'Afryka', 'tz': 'Afryka', 'et': 'Afryka', 'mz': 'Afryka', 'na': 'Afryka',
  'bw': 'Afryka',
  'au': 'Australia i Oceania', 'nz': 'Australia i Oceania',
}

export function getCountryCode(country: string): string | null {
  return countryCode(country) ?? null
}

export function getContinent(country: string): string | null {
  const code = getCountryCode(country)
  if (!code) return null
  return CONTINENT_MAP[code] ?? null
}
