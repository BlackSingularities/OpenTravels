import { useMemo } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { axisStyle, chartTooltipStyle, gridStyle, useChartPalette } from '../../config/chartTheme'
import { formatAiCredits, usdToAiCredits } from '../../utils/aiCredits'
import AdminPanel, { AdminEmpty, AdminLoading, Meter } from './AdminPanel'
import {
  PLAN_LABEL, aiOperationLabel, fmtAgo, fmtNum, useAdminAiUsage, useAdminSubscriptions,
} from './adminData'

function monthLabel(m: string) {
  const [y, mo] = m.split('-')
  return new Date(Number(y), Number(mo) - 1).toLocaleDateString('pl-PL', { month: 'short', year: '2-digit' })
}

export default function AiTab() {
  const { data: ai, isLoading } = useAdminAiUsage()
  const { data: subs = [] } = useAdminSubscriptions()
  const palette = useChartPalette()

  const months = useMemo(() => {
    const by = new Map(ai?.monthly.map(m => [m.month, m]) ?? [])
    const now = new Date()
    return Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      const m = by.get(key)
      return { label: monthLabel(key), Kredyty: m ? usdToAiCredits(m.usd) : 0, ops: m?.ops ?? 0 }
    })
  }, [ai])

  if (isLoading || !ai) return <AdminLoading />

  const renews = new Date(new Date(`${ai.period}T00:00:00`).getFullYear(), new Date(`${ai.period}T00:00:00`).getMonth() + 1, 1)
  const maxOp = Math.max(...ai.byOperation.map(o => o.usd), 0.000001)
  const maxModel = Math.max(...ai.byModel.map(o => o.usd), 0.000001)
  const limited = subs.filter(s => !s.isAdmin && (s.tier !== 'free' || (s.ai.limitUsd ?? 0) > 0))
    .sort((a, b) => (b.ai.usedUsd / (b.ai.limitUsd || 1)) - (a.ai.usedUsd / (a.ai.limitUsd || 1)))

  return (
    <div className="adm-stack">
      <dl className="adm-figures">
        <div><dt>Kredyty w tym miesiącu</dt><dd className="num">{formatAiCredits(ai.month.usd)}</dd></div>
        <div><dt>Operacje w tym miesiącu</dt><dd className="num">{fmtNum(ai.month.ops)}</dd></div>
        <div><dt>Koszt OpenRouter</dt><dd className="num">${ai.month.usd.toFixed(2)}</dd></div>
        <div><dt>Średnio na operację</dt><dd className="num">{ai.month.ops ? formatAiCredits(ai.month.usd / ai.month.ops) : '0'} kr.</dd></div>
        <div><dt>Od początku</dt><dd className="num">{formatAiCredits(ai.total.usd)}<small> kr.</small></dd></div>
        <div><dt>Odnowienie limitów</dt><dd className="num">{renews.toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' })}</dd></div>
      </dl>

      <div className="adm-grid adm-grid--2">
        <AdminPanel title="Kredyty miesięcznie" aside={<span className="adm-hint">100 kr. = 1 USD</span>}>
          <div className="adm-chart" style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={months} margin={{ top: 4, right: 0, bottom: 0, left: -20 }}>
                <CartesianGrid vertical={false} {...gridStyle} />
                <XAxis dataKey="label" tick={axisStyle} tickLine={false} axisLine={false} interval={1} />
                <YAxis allowDecimals={false} tick={axisStyle} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={chartTooltipStyle} cursor={{ fill: 'var(--fill)' }}
                  formatter={(v, _n, item) => [`${fmtNum(Number(v))} kr. w ${fmtNum((item.payload as { ops: number }).ops)} op.`, 'Zużycie']} />
                <Bar dataKey="Kredyty" fill={palette.seriesAt(0)} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </AdminPanel>

        <AdminPanel title="Funkcje w tym miesiącu">
          {ai.byOperation.length === 0 ? <AdminEmpty>W tym miesiącu nikt nie używał AI.</AdminEmpty> : (
            <ul className="adm-bars">
              {ai.byOperation.map(o => (
                <li key={o.operation}>
                  <span>{aiOperationLabel(o.operation)}</span>
                  <Meter value={o.usd} max={maxOp} tone="var(--teal)" label={aiOperationLabel(o.operation)} />
                  <span className="num">{formatAiCredits(o.usd)} kr.<small> {fmtNum(o.ops)}×</small></span>
                </li>
              ))}
            </ul>
          )}
          {ai.byModel.length > 0 && (
            <>
              <h3 className="adm-subhead">Modele</h3>
              <ul className="adm-bars">
                {ai.byModel.map(m => (
                  <li key={m.model}>
                    <span className="adm-ellipsis" title={m.model}>{m.model}</span>
                    <Meter value={m.usd} max={maxModel} tone="var(--navy-3)" label={m.model} />
                    <span className="num">{formatAiCredits(m.usd)} kr.<small> {fmtNum(m.ops)}×</small></span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </AdminPanel>

        <AdminPanel title="Limity kont" flush>
          {limited.length === 0 ? <AdminEmpty>Żadne konto nie ma płatnego planu ani własnego limitu.</AdminEmpty> : (
            <table className="adm-table adm-table--compact">
              <thead><tr><th>Konto</th><th>Plan</th><th>Wykorzystanie</th><th className="r">Kredyty</th></tr></thead>
              <tbody>
                {limited.map(s => {
                  const limit = s.ai.limitUsd ?? 0
                  const ratio = limit ? s.ai.usedUsd / limit : 0
                  return (
                    <tr key={s.userId}>
                      <td>{s.username}</td>
                      <td className="adm-muted">{PLAN_LABEL[s.tier] ?? s.planName}</td>
                      <td style={{ minWidth: 120 }}>
                        <Meter value={s.ai.usedUsd} max={limit} label="Wykorzystanie limitu"
                          tone={ratio >= 0.9 ? 'var(--bad)' : ratio >= 0.7 ? 'var(--warn)' : 'var(--teal)'} />
                      </td>
                      <td className="r num adm-nowrap">{formatAiCredits(s.ai.usedUsd)} / {formatAiCredits(limit)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </AdminPanel>

        <AdminPanel title="Konta w tym miesiącu" flush>
          {ai.byUser.length === 0 ? <AdminEmpty>Brak zużycia w tym miesiącu.</AdminEmpty> : (
            <table className="adm-table adm-table--compact">
              <thead><tr><th>Konto</th><th className="r">Operacje</th><th className="r">Kredyty</th><th className="r">Udział</th></tr></thead>
              <tbody>
                {ai.byUser.map(u => (
                  <tr key={u.userId}>
                    <td>{u.username}</td>
                    <td className="r num">{fmtNum(u.ops)}</td>
                    <td className="r num">{formatAiCredits(u.usd)}</td>
                    <td className="r num adm-muted">{ai.month.usd ? Math.round((u.usd / ai.month.usd) * 100) : 0}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </AdminPanel>
      </div>

      <AdminPanel title="Ostatnie operacje" aside={<span className="adm-hint">40 najnowszych</span>} flush>
        {ai.recent.length === 0 ? <AdminEmpty>Nikt jeszcze nie użył AI.</AdminEmpty> : (
          <div className="adm-table-scroll">
            <table className="adm-table">
              <thead><tr><th>Kiedy</th><th>Konto</th><th>Funkcja</th><th>Model</th><th className="r">Kredyty</th><th className="r">USD</th></tr></thead>
              <tbody>
                {ai.recent.map((r, i) => (
                  <tr key={`${r.at}-${i}`}>
                    <td className="adm-muted adm-nowrap">{fmtAgo(r.at)}</td>
                    <td>{r.username ?? '—'}</td>
                    <td>{aiOperationLabel(r.operation)}</td>
                    <td className="adm-muted adm-ellipsis">{r.model ?? '—'}</td>
                    <td className="r num">{formatAiCredits(r.usd)}</td>
                    <td className="r num adm-muted">{r.usd.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminPanel>
    </div>
  )
}
