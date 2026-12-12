import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import CountryFlag from '../../components/ui/CountryFlag'
import { axisStyle, chartTooltipStyle, gridStyle, useChartPalette } from '../../config/chartTheme'
import AdminPanel, { AdminEmpty, AdminLoading, Meter } from './AdminPanel'
import { fmtDate, fmtNum, useAdminAnalytics } from './adminData'
import { t } from '../../i18n'

export default function ContentTab() {
  const { data: a, isLoading } = useAdminAnalytics()
  const palette = useChartPalette()
  if (isLoading || !a) return <AdminLoading />
  const x = a.content_extras

  const kinds = [
    { label: t('Zdjęcia'), value: a.content.photos },
    { label: t('Wydatki i aktywności'), value: a.content.expenses },
    { label: t('Loty'), value: a.content.flights },
    { label: t('Noclegi'), value: x.accommodations },
    { label: t('Inne przejazdy'), value: a.content.other_transports },
    { label: t('Przejazdy autem'), value: a.content.car_trips },
    { label: t('Pamiątki'), value: x.souvenirs },
    { label: t('Plany podróży'), value: x.plans },
  ].sort((p, q) => q.value - p.value)
  const maxKind = Math.max(...kinds.map(k => k.value), 1)
  const maxCountry = Math.max(...x.topCountries.map(c => c.count), 1)

  return (
    <div className="adm-stack">
      <dl className="adm-figures">
        <div><dt>{t('Podróże')}</dt><dd className="num">{fmtNum(a.content.travels)}</dd></div>
        <div><dt>{t('Odwiedzone kraje')}</dt><dd className="num">{fmtNum(x.countries)}</dd></div>
        <div><dt>{t('Zdjęcia')}</dt><dd className="num">{fmtNum(a.content.photos)}</dd></div>
        <div><dt>{t('Zdjęcia bez podróży')}</dt><dd className="num">{fmtNum(x.photosUnassigned)}</dd></div>
        <div><dt>{t('Z podsumowaniem')}</dt><dd className="num">{fmtNum(x.withSummary)}<small> / {fmtNum(a.content.travels)}</small></dd></div>
      </dl>

      <div className="adm-grid adm-grid--2">
        <AdminPanel title={t('Rekordy według rodzaju')}>
          <ul className="adm-bars">
            {kinds.map(k => (
              <li key={k.label}>
                <span>{k.label}</span>
                <Meter value={k.value} max={maxKind} tone="var(--navy-3)" label={k.label} />
                <span className="num">{fmtNum(k.value)}</span>
              </li>
            ))}
          </ul>
        </AdminPanel>

        <AdminPanel title={t('Podróże według roku rozpoczęcia')}>
          {x.byYear.length === 0 ? <AdminEmpty>{t('Żadna podróż nie ma daty.')}</AdminEmpty> : (
            <div className="adm-chart" style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={x.byYear} margin={{ top: 4, right: 0, bottom: 0, left: -28 }}>
                  <CartesianGrid vertical={false} {...gridStyle} />
                  <XAxis dataKey="year" tick={axisStyle} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={axisStyle} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={chartTooltipStyle} cursor={{ fill: 'var(--fill)' }} formatter={v => [Number(v), t('Podróże')]} />
                  <Bar dataKey="count" fill={palette.seriesAt(0)} radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </AdminPanel>

        <AdminPanel title={t('Najczęstsze kraje')} aside={<span className="adm-hint">{t('liczba podróży')}</span>}>
          {x.topCountries.length === 0 ? <AdminEmpty>{t('Brak krajów w podróżach.')}</AdminEmpty> : (
            <ul className="adm-bars adm-bars--flags">
              {x.topCountries.map(c => (
                <li key={c.country}>
                  <span><CountryFlag country={c.country} /> {c.country}</span>
                  <Meter value={c.count} max={maxCountry} tone="var(--copper)" label={c.country} />
                  <span className="num">{fmtNum(c.count)}</span>
                </li>
              ))}
            </ul>
          )}
        </AdminPanel>

        <AdminPanel title={t('Najnowsze podróże')} flush>
          {x.recentTravels.length === 0 ? <AdminEmpty>{t('Brak podróży.')}</AdminEmpty> : (
            <table className="adm-table adm-table--compact">
              <thead><tr><th>{t('Podróż')}</th><th>{t('Konto')}</th><th className="r">{t('Termin')}</th></tr></thead>
              <tbody>
                {x.recentTravels.map(entry => (
                  <tr key={`${entry.username}-${entry.id}`}>
                    <td className="adm-ellipsis">{entry.name ?? entry.id}</td>
                    <td className="adm-muted">{entry.username}</td>
                    <td className="r num adm-nowrap">{fmtDate(entry.startDate)}{entry.endDate && entry.endDate !== entry.startDate ? ` – ${fmtDate(entry.endDate)}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </AdminPanel>
      </div>
    </div>
  )
}
