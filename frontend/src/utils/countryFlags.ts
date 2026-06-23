export const COUNTRY_CODE_MAP: Record<string, string> = {
  'polska': 'pl', 'poland': 'pl',
  'niemcy': 'de', 'germany': 'de',
  'francja': 'fr', 'france': 'fr',
  'włochy': 'it', 'italy': 'it',
  'hiszpania': 'es', 'spain': 'es',
  'chorwacja': 'hr', 'croatia': 'hr',
  'czechy': 'cz', 'czech republic': 'cz',
  'austria': 'at',
  'węgry': 'hu', 'hungary': 'hu',
  'słowacja': 'sk', 'slovakia': 'sk',
  'słowenia': 'si', 'slovenia': 'si',
  'grecja': 'gr', 'greece': 'gr',
  'portugalia': 'pt', 'portugal': 'pt',
  'holandia': 'nl', 'netherlands': 'nl',
  'belgia': 'be', 'belgium': 'be',
  'szwajcaria': 'ch', 'switzerland': 'ch',
  'dania': 'dk', 'denmark': 'dk',
  'szwecja': 'se', 'sweden': 'se',
  'norwegia': 'no', 'norway': 'no',
  'finlandia': 'fi', 'finland': 'fi',
  'islandia': 'is', 'iceland': 'is',
  'wielka brytania': 'gb', 'uk': 'gb', 'united kingdom': 'gb',
  'irlandia': 'ie', 'ireland': 'ie',
  'turcja': 'tr', 'turkey': 'tr',
  'japonia': 'jp', 'japan': 'jp',
  'chiny': 'cn', 'china': 'cn',
  'tajlandia': 'th', 'thailand': 'th',
  'wietnam': 'vn', 'vietnam': 'vn',
  'indonezja': 'id', 'indonesia': 'id',
  'malezja': 'my', 'malaysia': 'my',
  'singapur': 'sg', 'singapore': 'sg',
  'indie': 'in', 'india': 'in',
  'usa': 'us', 'stany zjednoczone': 'us', 'united states': 'us',
  'kanada': 'ca', 'canada': 'ca',
  'meksyk': 'mx', 'mexico': 'mx',
  'brazylia': 'br', 'brazil': 'br',
  'argentyna': 'ar', 'argentina': 'ar',
  'maroko': 'ma', 'morocco': 'ma',
  'egipt': 'eg', 'egypt': 'eg',
  'kenia': 'ke', 'kenya': 'ke',
  'rpa': 'za', 'south africa': 'za',
  'australia': 'au',
  'nowa zelandia': 'nz', 'new zealand': 'nz',
  'bułgaria': 'bg', 'bulgaria': 'bg',
  'rumunia': 'ro', 'romania': 'ro',
  'serbia': 'rs',
  'bośnia i hercegowina': 'ba', 'bosnia': 'ba',
  'czarnogóra': 'me', 'montenegro': 'me',
  'albania': 'al',
  'macedonia': 'mk',
  'kosowo': 'xk', 'kosovo': 'xk',
  'litwa': 'lt', 'lithuania': 'lt',
  'łotwa': 'lv', 'latvia': 'lv',
  'estonia': 'ee',
  'ukraina': 'ua', 'ukraine': 'ua',
  'białoruś': 'by', 'belarus': 'by',
  'rosja': 'ru', 'russia': 'ru',
  'kambodża': 'kh', 'cambodia': 'kh',
  'laos': 'la',
  'myanmar': 'mm', 'birma': 'mm',
  'filipiny': 'ph', 'philippines': 'ph',
  'korea południowa': 'kr', 'south korea': 'kr',
  'tajwan': 'tw', 'taiwan': 'tw',
  'hongkong': 'hk', 'hong kong': 'hk',
  'zjednoczone emiraty arabskie': 'ae', 'uae': 'ae', 'emiraty': 'ae',
  'katar': 'qa', 'qatar': 'qa',
  'izrael': 'il', 'israel': 'il',
  'jordania': 'jo', 'jordan': 'jo',
  'malta': 'mt',
  'watykan': 'va', 'vatican': 'va',
  'cypr': 'cy', 'cyprus': 'cy',
  'luksemburg': 'lu', 'luxembourg': 'lu',
  'liechtenstein': 'li',
  'monako': 'mc', 'monaco': 'mc',
  'andora': 'ad', 'andorra': 'ad',
  'san marino': 'sm',
}

export function getFlagUrl(country: string, _size?: string): string | null {
  const code = COUNTRY_CODE_MAP[country.toLowerCase()]
  if (!code) return null
  return `https://flagcdn.com/h40/${code}.png`
}

export function getFlagIsoCode(country: string): string {
  return COUNTRY_CODE_MAP[country.toLowerCase()] ?? ''
}

// Returns 'fi fi-{code}' CSS class for flag-icons package, or '' if unknown
export function getFlagEmoji(country: string): string {
  const code = COUNTRY_CODE_MAP[country.toLowerCase()]
  if (!code) return ''
  return `fi fi-${code}`
}
