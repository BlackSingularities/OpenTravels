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
  'mołdawia': 'md', 'moldova': 'md',
  'gruzja': 'ge', 'georgia': 'ge',
  'armenia': 'am',
  'azerbejdżan': 'az', 'azerbaijan': 'az',
  'kazachstan': 'kz', 'kazakhstan': 'kz',
  'uzbekistan': 'uz',
  'peru': 'pe',
  'chile': 'cl',
  'kolumbia': 'co', 'colombia': 'co',
  'kuba': 'cu', 'cuba': 'cu',
  'dominikana': 'do', 'dominican republic': 'do',
  'kostaryka': 'cr', 'costa rica': 'cr',
  'panama': 'pa',
  'ghana': 'gh',
  'nigeria': 'ng',
  'tanzania': 'tz',
  'etiopia': 'et', 'ethiopia': 'et',
  'mozambik': 'mz', 'mozambique': 'mz',
  'namibia': 'na',
  'botswana': 'bw',
  'sri lanka': 'lk',
  'nepal': 'np',
  'bangladesz': 'bd', 'bangladesh': 'bd',
  'pakistan': 'pk',
  'iran': 'ir',
  'irak': 'iq', 'iraq': 'iq',
  'arabia saudyjska': 'sa', 'saudi arabia': 'sa',
  'kuwejt': 'kw', 'kuwait': 'kw',
  'oman': 'om',
  'bahrajn': 'bh', 'bahrain': 'bh',
}

// Every ISO region the browser knows, by its Polish and English name — so a country missing
// from the hand-written map above (Iran, Malezja, Zjednoczone Emiraty Arabskie…) still gets a flag.
let byDisplayName: Map<string, string> | null = null
const norm = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '').replace(/ł/g, 'l')
/** ISO 3166 code (lower case) for a country name in Polish or English. */
export function countryCode(country: string): string | undefined {
  const direct = COUNTRY_CODE_MAP[country.toLowerCase()]
  if (direct) return direct
  if (!byDisplayName) {
    byDisplayName = new Map()
    try {
      const names = ['pl', 'en'].map(l => new Intl.DisplayNames([l], { type: 'region' }))
      const A = 65
      for (let i = 0; i < 26; i++) for (let j = 0; j < 26; j++) {
        const code = String.fromCharCode(A + i, A + j)
        for (const dn of names) {
          const name = dn.of(code)
          if (name && name !== code) byDisplayName.set(norm(name), code.toLowerCase())
        }
      }
    } catch { /* old browser — the hand-written map only */ }
  }
  return byDisplayName.get(norm(country))
}

// Returns 'fi fi-{code}' CSS class for flag-icons package, or '' if unknown
export function getFlagEmoji(country: string): string {
  const code = countryCode(country)
  if (!code) return ''
  return `fi fi-${code}`
}
