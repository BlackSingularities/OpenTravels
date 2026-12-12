/** The two moments of the tour that happen outside the web app: an e-mail and a phone. */
import { useMemo } from 'react'
import { t } from '../../i18n'
import BrandLogo from '../../components/brand/BrandLogo'

export type SceneName = 'mail' | 'phone'

export function MailScene() {
  return (
    <div className="tour-scene tour-mail">
      <div className="tour-mail-card">
        <div className="tour-mail-head">
          <span className="tour-mail-row"><b>{t('Od')}</b> bilhetes@cp.pt</span>
          <span className="tour-mail-row"><b>{t('Do')}</b> {t('podroze')}<span className="tour-mail-tag">+{t('lizbona')}</span>@{t('dom.example')}</span>
          <span className="tour-mail-subject">{t('Potwierdzenie rezerwacji: pociąg Lizbona - Porto')}</span>
        </div>
        <div className="tour-mail-body">
          <span className="tour-line" style={{ width: '82%' }} />
          <span className="tour-line" style={{ width: '64%' }} />
          <div className="tour-mail-ticket">
            <b>Alfa Pendular</b>
            <span>Lisboa Santa Apolónia 09:39 → Porto Campanhã 12:28</span>
            <span>CP-88213 · {t('wagon 3, miejsce 42')}</span>
          </div>
          <span className="tour-line" style={{ width: '70%' }} />
          <span className="tour-mail-attach">bilhete-CP-88213.pdf</span>
        </div>
      </div>
      <div className="tour-mail-server">
        <div className="tour-server-mark"><BrandLogo compact /></div>
        <span className="tour-server-label">{t('Twój serwer')}</span>
        <span className="tour-server-step tour-step-1">{t('Mail przypisany do podróży „Lizbona i Porto”')}</span>
        <span className="tour-server-step tour-step-2">{t('AI czyta bilet i treść')}</span>
        <span className="tour-server-step tour-step-3">{t('3 zmiany czekają na zatwierdzenie')}</span>
      </div>
    </div>
  )
}

/** A QR-looking grid: three finder squares and a fixed pseudo-random fill. */
function QrPattern() {
  const cells = useMemo(() => {
    const n = 25, out: [number, number][] = []
    let seed = 7
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    const finder = (x: number, y: number) => (x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!finder(x, y) && rnd() > 0.52) out.push([x, y])
    return out
  }, [])
  const finder = (x: number, y: number) => (
    <g key={`${x}-${y}`}>
      <rect x={x} y={y} width={7} height={7} fill="currentColor" />
      <rect x={x + 1} y={y + 1} width={5} height={5} fill="#fff" />
      <rect x={x + 2} y={y + 2} width={3} height={3} fill="currentColor" />
    </g>
  )
  return (
    <svg viewBox="-2 -2 29 29" className="tour-qr" aria-hidden>
      <rect x={-2} y={-2} width={29} height={29} fill="#fff" />
      {cells.map(([x, y]) => <rect key={`${x}:${y}`} x={x} y={y} width={1} height={1} fill="currentColor" />)}
      {finder(0, 0)}{finder(18, 0)}{finder(0, 18)}
    </svg>
  )
}

export function PhoneScene() {
  return (
    <div className="tour-scene tour-phone-scene">
      <div className="tour-pair-card">
        <h3>{t('Sparuj telefon')}</h3>
        <p>{t('Zeskanuj kod aplikacją OpenTravels na Androidzie.')}</p>
        <QrPattern />
      </div>
      <div className="tour-phone">
        <div className="tour-phone-screen">
          <div className="tour-phone-scan"><QrPattern /><span className="tour-scan-line" /></div>
          <div className="tour-phone-ok">
            <span className="tour-ok-dot">✓</span>
            <b>{t('Połączono z OpenTravels')}</b>
            <span>{t('Podróże, plan i przypomnienia są w telefonie.')}</span>
          </div>
          <div className="tour-phone-note">
            <span className="tour-note-app"><BrandLogo compact /> OpenTravels</span>
            <b>{t('Odprawa otwarta: TP1245')}</b>
            <span>{t('Warszawa → Lizbona, wylot jutro o 06:15')}</span>
          </div>
        </div>
      </div>
    </div>
  )
}
