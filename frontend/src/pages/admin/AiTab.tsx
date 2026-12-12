import { useMemo } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { axisStyle, chartTooltipStyle, gridStyle, useChartPalette } from '../../config/chartTheme'
import AdminPanel, { AdminEmpty, AdminLoading, Meter } from './AdminPanel'
import {
  aiOperationLabel, fmtAgo, fmtNum, fmtUsd, useAdminAiUsage,
} from './adminData'
import { locale, t } from '../../i18n'

function monthLabel(m: string) {
  const [y, mo] = m.split('-')
  return new Date(Number(y), Number(mo) - 1).toLocaleDateString(locale, { month: 'short', year: '2-digit' })
}

export default function AiTab() {
  const { data: ai, isLoading } = useAdminAiUsage()
  const palette = useChartPalette()

  const months = useMemo(() => {
    const by = new Map(ai?.monthly.map(m => [m.month, m]) ?? [])
    const now = new Date()
    return Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      const m = by.get(key)
      return { label: monthLabel(key), usd: m?.usd ?? 0, ops: m?.ops ?? 0 }
    })
  }, [ai])

  if (isLoading || !ai) return <AdminLoading />

  const maxOp = Math.max(...ai.byOperation.map(o => o.usd), 0.000001)
  const maxModel = Math.max(...ai.byModel.map(o => o.usd), 0.000001)

  return (
    <div className="adm-stack">
      <dl className="adm-figures">
        <div><dt>{t('Koszt w tym miesiącu')}</dt><dd className="num">{fmtUsd(ai.month.usd)}</dd></div>
        <div><dt>{t('Operacje w tym miesiącu')}</dt><dd className="num">{fmtNum(ai.month.ops)}</dd></div>
        <div><dt>{t('Średnio na operację')}</dt><dd className="num">{fmtUsd(ai.month.ops ? ai.month.usd / ai.month.ops : 0)}</dd></div>
        <div><dt>{t('Od początku')}</dt><dd className="num">{fmtUsd(ai.total.usd)}</dd></div>
      </dl>

      <div className="adm-grid adm-grid--2">
        <AdminPanel title={t('Koszt miesięcznie')} aside={<span className="adm-hint">{t('w dolarach, według dostawcy')}</span>}>
          <div className="adm-chart" style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={months} margin={{ top: 4, right: 0, bottom: 0, left: -20 }}>
                <CartesianGrid vertical={false} {...gridStyle} />
                <XAxis dataKey="label" tick={axisStyle} tickLine={false} axisLine={false} interval={1} />
                <YAxis tick={axisStyle} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={chartTooltipStyle} cursor={{ fill: 'var(--fill)' }}
                  formatter={(v, _n, item) => [t('{v} w {ops} op.', { v: fmtUsd(Number(v)), ops: fmtNum((item.payload as { ops: number }).ops) }), t('Zużycie')]} />
                <Bar dataKey="usd" fill={palette.seriesAt(0)} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </AdminPanel>

        <AdminPanel title={t('Funkcje w tym miesiącu')}>
          {ai.byOperation.length === 0 ? <AdminEmpty>{t('W tym miesiącu nikt nie używał AI.')}</AdminEmpty> : (
            <ul className="adm-bars">
              {ai.byOperation.map(o => (
                <li key={o.operation}>
                  <span>{aiOperationLabel(o.operation)}</span>
                  <Meter value={o.usd} max={maxOp} tone="var(--teal)" label={aiOperationLabel(o.operation)} />
                  <span className="num">{fmtUsd(o.usd)}<small> {fmtNum(o.ops)}×</small></span>
                </li>
              ))}
            </ul>
          )}
          {ai.byModel.length > 0 && (
            <>
              <h3 className="adm-subhead">{t('Modele')}</h3>
              <ul className="adm-bars">
                {ai.byModel.map(m => (
                  <li key={m.model}>
                    <span className="adm-ellipsis" title={m.model}>{m.model}</span>
                    <Meter value={m.usd} max={maxModel} tone="var(--navy-3)" label={m.model} />
                    <span className="num">{fmtUsd(m.usd)}<small> {fmtNum(m.ops)}×</small></span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </AdminPanel>

        <AdminPanel title={t('Konta w tym miesiącu')} flush>
          {ai.byUser.length === 0 ? <AdminEmpty>{t('Brak zużycia w tym miesiącu.')}</AdminEmpty> : (
            <table className="adm-table adm-table--compact">
              <thead><tr><th>{t('Konto')}</th><th className="r">{t('Operacje')}</th><th className="r">{t('Koszt')}</th><th className="r">{t('Udział')}</th></tr></thead>
              <tbody>
                {ai.byUser.map(u => (
                  <tr key={u.userId}>
                    <td>{u.username}</td>
                    <td className="r num">{fmtNum(u.ops)}</td>
                    <td className="r num">{fmtUsd(u.usd)}</td>
                    <td className="r num adm-muted">{ai.month.usd ? Math.round((u.usd / ai.month.usd) * 100) : 0}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </AdminPanel>
      </div>

      <AdminPanel title={t('Ostatnie operacje')} aside={<span className="adm-hint">{t('40 najnowszych')}</span>} flush>
        {ai.recent.length === 0 ? <AdminEmpty>{t('Nikt jeszcze nie użył AI.')}</AdminEmpty> : (
          <div className="adm-table-scroll">
            <table className="adm-table">
              <thead><tr><th>{t('Kiedy')}</th><th>{t('Konto')}</th><th>{t('Funkcja')}</th><th>{t('Model')}</th><th className="r">{t('Koszt')}</th></tr></thead>
              <tbody>
                {ai.recent.map((r, i) => (
                  <tr key={`${r.at}-${i}`}>
                    <td className="adm-muted adm-nowrap">{fmtAgo(r.at)}</td>
                    <td>{r.username ?? '—'}</td>
                    <td>{aiOperationLabel(r.operation)}</td>
                    <td className="adm-muted adm-ellipsis">{r.model ?? '—'}</td>
                    <td className="r num">{fmtUsd(r.usd)}</td>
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
