import { useQueryClient } from '@tanstack/react-query'
import { RefreshCw } from '../../components/icons/symbols'
import AdminPanel, { AdminEmpty, AdminLoading, Meter } from './AdminPanel'
import {
  CACHE_SOURCE_LABEL, fmtAgo, fmtBytes, fmtDateTimeShort, fmtNum, fmtUptime, useAdminSystem,
} from './adminData'
import type { Ping } from '../AdminPage'
import { locale, t } from '../../i18n'

const TABLE_LABEL: Record<string, string> = {
  users: t('Konta'), travels: t('Podróże'), photos: t('Zdjęcia'), flights: t('Loty'), car_trips: t('Przejazdy autem'),
  other_transports: t('Inne przejazdy'), expenses: t('Wydatki i aktywności'), souvenirs: t('Pamiątki'),
  travel_plans: t('Plany podróży'), ai_usage: 'Operacje AI',
  external_cache: t('Cache zewnętrznych API'), app_settings: t('Ustawienia aplikacji'),
  library_items: t('Zdjęcia z NAS'), library_folders: 'Foldery NAS', recordings: 'Nagrania GPS', recording_points: t('Punkty nagrań GPS'),
}

// Storage areas take the chart series order; the remainder of the disk is a neutral fill.
const AREA_TONE: Record<string, string> = {
  db: 'var(--navy-3)', photos: 'var(--copper)', stays: 'var(--cat-stay)', souvenirs: 'var(--cat-activity)',
  tickets: 'var(--cat-transport)', timeline: 'var(--cat-food)', thumbs: 'var(--teal)', gpx: 'var(--info)',
  csv: 'var(--ink-3)', models3d: 'var(--cat-shopping)', apk: 'var(--navy-2, var(--ink-2))', other: 'var(--cat-other)',
}

/** Where this page is really served from — not the configured address, which goes stale after a move. */
const appAddress = () => `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}`

export default function SystemTab({ ping }: { ping: Ping }) {
  const qc = useQueryClient()
  const { data: s, isLoading, isFetching } = useAdminSystem()
  if (isLoading || !s) return <AdminLoading />

  const appBytes = s.storage.reduce((sum, x) => sum + x.bytes, 0)
  const tables = Object.entries(s.database.tables).sort((a, b) => b[1] - a[1])
  const maxRows = Math.max(...tables.map(timer => timer[1]), 1)

  return (
    <div className="adm-stack">
      <dl className="adm-figures">
        <div className={`adm-tone--${ping.state === 'ok' ? 'ok' : ping.state === 'checking' ? 'ink' : ping.state === 'slow' ? 'warn' : 'bad'}`}>
          <dt>{t('Odpowiedź API')}</dt><dd className="num">{ping.ms !== null ? <>{ping.ms}<small> {t('ms')}</small></> : ping.state === 'error' ? 'brak' : '…'}</dd>
        </div>
        <div><dt>{t('Zapytania do bazy')}</dt><dd className="num">{s.database.queryMs.toLocaleString(locale)}<small> {t('ms')}</small></dd></div>
        <div><dt>{t('Działa od')}</dt><dd className="num" title={fmtDateTimeShort(s.app.startedAt)}>{fmtUptime(s.app.uptimeSeconds)}</dd></div>
        <div><dt>{t('Pliki aplikacji')}</dt><dd className="num">{fmtBytes(appBytes)}</dd></div>
        <div><dt>{t('Wolne miejsce')}</dt><dd className="num">{s.disk ? fmtBytes(s.disk.free) : '—'}</dd></div>
        <div><dt>{t('Wersja')}</dt><dd className="num">{s.app.version}</dd></div>
      </dl>

      <AdminPanel
        title={t('Dysk')}
        aside={
          <button type="button" className="btn-quiet" disabled={isFetching} onClick={() => qc.invalidateQueries({ queryKey: ['admin', 'system'] })}>
            <RefreshCw size={14} className={isFetching ? 'admin-spin' : undefined} /> {t('Przelicz')}
          </button>
        }
      >
        {s.disk && (
          <div className="adm-disk">
            <div className="adm-disk-bar" role="img" aria-label={t('Zajęte {used} z {total}', { used: fmtBytes(s.disk.used), total: fmtBytes(s.disk.total) })}>
              {s.storage.filter(x => x.bytes > 0).map(x => (
                <span key={x.key} style={{ flexGrow: x.bytes, background: AREA_TONE[x.key] }} title={`${x.label}: ${fmtBytes(x.bytes)}`} />
              ))}
              <span className="adm-disk-other" style={{ flexGrow: Math.max(s.disk.used - appBytes, 0) }} title={t('Inne pliki na dysku: {used}', { used: fmtBytes(s.disk.used - appBytes) })} />
              <span className="adm-disk-free" style={{ flexGrow: s.disk.free }} title={t('Wolne: {free}', { free: fmtBytes(s.disk.free) })} />
            </div>
            <p className="adm-hint num">
              {t('Zajęte')} {fmtBytes(s.disk.used)} z {fmtBytes(s.disk.total)} ({Math.round((s.disk.used / s.disk.total) * 100)}{t('%). Aplikacja zajmuje')} {fmtBytes(appBytes)}.
            </p>
          </div>
        )}
        <table className="adm-table adm-table--compact adm-table--bare">
          <thead><tr><th>{t('Obszar')}</th><th className="r">{t('Pliki')}</th><th className="r">{t('Rozmiar')}</th><th>{t('Udział')}</th></tr></thead>
          <tbody>
            {s.storage.map(x => (
              <tr key={x.key}>
                <td><span className="adm-swatch" style={{ background: AREA_TONE[x.key] }} />{x.label}</td>
                <td className="r num adm-muted">{x.files === null ? '—' : fmtNum(x.files)}</td>
                <td className="r num">{fmtBytes(x.bytes)}</td>
                <td style={{ width: '30%' }}><Meter value={x.bytes} max={appBytes} tone={AREA_TONE[x.key]} label={x.label} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </AdminPanel>

      <div className="adm-grid adm-grid--2">
        <AdminPanel title={t('Baza danych')} aside={<span className="adm-hint num">{fmtBytes(s.database.sizeBytes)}</span>}>
          <dl className="adm-facts adm-facts--list">
            <div><dt>{t('Tryb dziennika')}</dt><dd className="num">{s.database.journalMode.toUpperCase()}</dd></div>
            <div><dt>{t('Plik WAL')}</dt><dd className="num">{fmtBytes(s.database.walBytes)}</dd></div>
            <div><dt>{t('Puste strony do odzyskania')}</dt><dd className="num">{fmtBytes(s.database.freeBytes)}</dd></div>
          </dl>
          <h3 className="adm-subhead">{t('Wiersze w tabelach')}</h3>
          <ul className="adm-bars">
            {tables.map(([name, rows]) => (
              <li key={name}>
                <span title={name}>{TABLE_LABEL[name] ?? name}</span>
                <Meter value={rows} max={maxRows} tone="var(--navy-3)" label={name} />
                <span className="num">{fmtNum(rows)}</span>
              </li>
            ))}
          </ul>
        </AdminPanel>

        <div className="adm-stack">
          <AdminPanel title={t('Cache zewnętrznych API')} flush>
            {s.cache.length === 0 ? <AdminEmpty>{t('Cache jest pusty.')}</AdminEmpty> : (
              <table className="adm-table adm-table--compact">
                <thead><tr><th>{t('Źródło')}</th><th className="r">{t('Wpisy')}</th><th className="r">{t('Rozmiar')}</th><th>{t('Najnowszy')}</th></tr></thead>
                <tbody>
                  {s.cache.map(c => (
                    <tr key={c.source}>
                      <td>{CACHE_SOURCE_LABEL[c.source] ?? c.source}</td>
                      <td className="r num">{fmtNum(c.entries)}</td>
                      <td className="r num adm-muted">{fmtBytes(c.bytes)}</td>
                      <td className="adm-muted adm-nowrap" title={t('Najstarszy: {oldest}', { oldest: fmtDateTimeShort(c.oldest) })}>{fmtAgo(c.newest)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </AdminPanel>

          <AdminPanel title={t('Środowisko')}>
            <dl className="adm-facts adm-facts--list">
              <div><dt>{t('Adres aplikacji')}</dt><dd className="adm-ellipsis">{appAddress()}</dd></div>
              {s.app.baseUrl && s.app.baseUrl.replace(/\/$/, '') !== appAddress() && (
                <div><dt>{t('Adres w linkach e-mail')}</dt><dd className="adm-ellipsis" title={t('APP_BASE_URL w konfiguracji serwera')}>{s.app.baseUrl}</dd></div>
              )}
              <div><dt>{t('Uruchomiono')}</dt><dd className="num">{fmtDateTimeShort(s.app.startedAt)}</dd></div>
              <div><dt>{t('Python')}</dt><dd className="num">{s.runtime.python}</dd></div>
              <div><dt>{t('SQLite')}</dt><dd className="num">{s.runtime.sqlite}</dd></div>
              <div><dt>{t('System')}</dt><dd>{s.runtime.platform}</dd></div>
              <div><dt>{t('Wyznaczanie tras')}</dt><dd className="adm-ellipsis" title={s.integrations.brouter}>{s.integrations.brouter}</dd></div>
              <div><dt>{t('Raportowanie błędów')}</dt><dd>{s.integrations.sentry ? t('Sentry włączone') : t('wyłączone')}</dd></div>
            </dl>
          </AdminPanel>
        </div>
      </div>
    </div>
  )
}
