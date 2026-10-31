import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Trash2 } from 'lucide-react'
import { adminApi } from '../../api/auth'
import CountryFlag from '../../components/ui/CountryFlag'
import { axisStyle, chartTooltipStyle, gridStyle, useChartPalette } from '../../config/chartTheme'
import AdminPanel, { AdminEmpty, AdminLoading, Meter } from './AdminPanel'
import { fmtAgo, fmtDate, fmtNum, useAdminAnalytics, useAdminShares } from './adminData'

export default function ContentTab() {
  const { data: a, isLoading } = useAdminAnalytics()
  const palette = useChartPalette()
  if (isLoading || !a) return <AdminLoading />
  const x = a.content_extras

  const kinds = [
    { label: 'Zdjęcia', value: a.content.photos },
    { label: 'Wydatki i aktywności', value: a.content.expenses },
    { label: 'Loty', value: a.content.flights },
    { label: 'Noclegi', value: x.accommodations },
    { label: 'Inne przejazdy', value: a.content.other_transports },
    { label: 'Przejazdy autem', value: a.content.car_trips },
    { label: 'Pamiątki', value: x.souvenirs },
    { label: 'Plany podróży', value: x.plans },
  ].sort((p, q) => q.value - p.value)
  const maxKind = Math.max(...kinds.map(k => k.value), 1)
  const maxCountry = Math.max(...x.topCountries.map(c => c.count), 1)

  return (
    <div className="adm-stack">
      <dl className="adm-figures">
        <div><dt>Podróże</dt><dd className="num">{fmtNum(a.content.travels)}</dd></div>
        <div><dt>Odwiedzone kraje</dt><dd className="num">{fmtNum(x.countries)}</dd></div>
        <div><dt>Zdjęcia</dt><dd className="num">{fmtNum(a.content.photos)}</dd></div>
        <div><dt>Zdjęcia bez podróży</dt><dd className="num">{fmtNum(x.photosUnassigned)}</dd></div>
        <div><dt>Z podsumowaniem</dt><dd className="num">{fmtNum(x.withSummary)}<small> / {fmtNum(a.content.travels)}</small></dd></div>
        <div><dt>Aktywne linki</dt><dd className="num">{fmtNum(a.sharing.tokens_active)}<small> / {fmtNum(a.sharing.tokens_total)}</small></dd></div>
      </dl>

      <div className="adm-grid adm-grid--2">
        <AdminPanel title="Rekordy według rodzaju">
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

        <AdminPanel title="Podróże według roku rozpoczęcia">
          {x.byYear.length === 0 ? <AdminEmpty>Żadna podróż nie ma daty.</AdminEmpty> : (
            <div className="adm-chart" style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={x.byYear} margin={{ top: 4, right: 0, bottom: 0, left: -28 }}>
                  <CartesianGrid vertical={false} {...gridStyle} />
                  <XAxis dataKey="year" tick={axisStyle} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={axisStyle} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={chartTooltipStyle} cursor={{ fill: 'var(--fill)' }} formatter={v => [Number(v), 'Podróże']} />
                  <Bar dataKey="count" fill={palette.seriesAt(0)} radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </AdminPanel>

        <AdminPanel title="Najczęstsze kraje" aside={<span className="adm-hint">liczba podróży</span>}>
          {x.topCountries.length === 0 ? <AdminEmpty>Brak krajów w podróżach.</AdminEmpty> : (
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

        <AdminPanel title="Najnowsze podróże" flush>
          {x.recentTravels.length === 0 ? <AdminEmpty>Brak podróży.</AdminEmpty> : (
            <table className="adm-table adm-table--compact">
              <thead><tr><th>Podróż</th><th>Konto</th><th className="r">Termin</th></tr></thead>
              <tbody>
                {x.recentTravels.map(t => (
                  <tr key={`${t.username}-${t.id}`}>
                    <td className="adm-ellipsis">{t.name ?? t.id}</td>
                    <td className="adm-muted">{t.username}</td>
                    <td className="r num adm-nowrap">{fmtDate(t.startDate)}{t.endDate && t.endDate !== t.startDate ? ` – ${fmtDate(t.endDate)}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </AdminPanel>
      </div>

      <SharesPanel />
    </div>
  )
}

function SharesPanel() {
  const qc = useQueryClient()
  const { data: shares = [], isLoading } = useAdminShares()
  const [showExpired, setShowExpired] = useState(false)
  const [confirm, setConfirm] = useState<number | null>(null)
  const revoke = useMutation({
    mutationFn: (id: number) => adminApi.revokeShare(id),
    onSuccess: () => { setConfirm(null); qc.invalidateQueries({ queryKey: ['admin'] }) },
  })
  const visible = showExpired ? shares : shares.filter(s => s.active)
  const expired = shares.length - shares.filter(s => s.active).length

  return (
    <AdminPanel
      title="Publiczne linki do podróży"
      flush
      aside={expired > 0 ? (
        <label className="adm-check"><input type="checkbox" checked={showExpired} onChange={e => setShowExpired(e.target.checked)} /> Pokaż wygasłe ({expired})</label>
      ) : undefined}
    >
      {isLoading ? <AdminLoading /> : visible.length === 0 ? <AdminEmpty>Nikt nie udostępnia teraz żadnej podróży.</AdminEmpty> : (
        <div className="adm-table-scroll">
          <table className="adm-table">
            <thead><tr><th>Podróż</th><th>Konto</th><th>Utworzony</th><th>Wygasa</th><th aria-label="Akcje" /></tr></thead>
            <tbody>
              {visible.map(s => (
                <tr key={s.id} className={s.active ? undefined : 'is-dim'}>
                  <td className="adm-ellipsis">
                    {s.travelName ?? <span className="adm-muted">usunięta podróż</span>}
                  </td>
                  <td className="adm-muted">{s.username ?? '—'}</td>
                  <td className="adm-muted adm-nowrap">{fmtAgo(s.createdAt)}</td>
                  <td className="adm-nowrap">{s.expiresAt ? fmtDate(s.expiresAt) : 'bezterminowo'}{!s.active && <span className="adm-status adm-status--red">wygasł</span>}</td>
                  <td className="r">
                    {confirm === s.id ? (
                      <div className="adm-row-actions">
                        <button type="button" className="adm-btn adm-btn--bad" disabled={revoke.isPending} onClick={() => revoke.mutate(s.id)}>Unieważnij</button>
                        <button type="button" className="btn-quiet" onClick={() => setConfirm(null)}>Anuluj</button>
                      </div>
                    ) : (
                      <button type="button" className="icon-btn" title="Unieważnij link" aria-label="Unieważnij link" onClick={() => setConfirm(s.id)}>
                        <Trash2 size={15} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="adm-panel-note">Unieważniony link przestaje działać od razu. Właściciel może utworzyć nowy w widoku podróży.</p>
    </AdminPanel>
  )
}
