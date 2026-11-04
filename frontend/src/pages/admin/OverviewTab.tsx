import { useMemo } from 'react'
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import {
  UserPlus, UserCheck, KeyRound, LogIn, Sparkles, Share2, ShieldCheck,
  Clock, Mail, Bot, Gauge, CheckCircle2, ChevronRight,
} from 'lucide-react'
import AdminPanel, { AdminEmpty, AdminLoading } from './AdminPanel'
import {
  aiOperationLabel, dayKey, plural, fmtNum, fmtTime, useAdminActivity, useAdminAiUsage,
  useAdminAnalytics, useAdminSubscriptions, useAdminSystem, useAdminUsers,
  type ActivityEvent, type ActivityKind,
} from './adminData'
import { userStatus } from './UserManageModal'
import { formatAiCredits, usdToAiCredits } from '../../utils/aiCredits'
import { axisStyle, chartTooltipStyle, gridStyle, useChartPalette } from '../../config/chartTheme'
import type { AdminTab, Ping } from '../AdminPage'

const EVENT: Record<ActivityKind, { icon: React.ElementType; text: (e: ActivityEvent) => string; tone: string }> = {
  registered: { icon: UserPlus, text: () => 'nowe konto', tone: 'copper' },
  approved: { icon: ShieldCheck, text: () => 'konto zatwierdzone', tone: 'info' },
  activated: { icon: UserCheck, text: () => 'konto aktywowane', tone: 'ok' },
  login: { icon: LogIn, text: () => 'ostatnie logowanie', tone: 'ink' },
  password: { icon: KeyRound, text: () => 'zmiana hasła', tone: 'warn' },
  ai: { icon: Sparkles, text: e => `${aiOperationLabel(e.detail ?? '')}, ${formatAiCredits(e.usd)} kr.`, tone: 'teal' },
  share: { icon: Share2, text: e => `udostępniony link${e.detail ? `: ${e.detail}` : ''}`, tone: 'info' },
}

function dayHeading(key: string) {
  const today = new Date().toLocaleDateString('sv-SE')
  const y = new Date(Date.now() - 86_400_000).toLocaleDateString('sv-SE')
  if (key === today) return 'Dziś'
  if (key === y) return 'Wczoraj'
  const d = new Date(`${key}T12:00:00`)
  return d.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}

export default function OverviewTab({ go, ping }: { go: (t: AdminTab) => void; ping: Ping }) {
  const { data: users = [] } = useAdminUsers()
  const { data: subs = [] } = useAdminSubscriptions()
  const { data: analytics } = useAdminAnalytics()
  const { data: ai } = useAdminAiUsage()
  const { data: system } = useAdminSystem()
  const { data: events = [], isLoading: loadingEvents } = useAdminActivity()
  const palette = useChartPalette()

  // ── things that wait for the admin ──
  const attention = useMemo(() => {
    const items: { key: string; icon: React.ElementType; tone: string; text: string; tab: AdminTab; action: string }[] = []
    const pending = users.filter(u => userStatus(u) === 'pending')
    if (pending.length) items.push({
      key: 'pending', icon: UserPlus, tone: 'copper', tab: 'users', action: 'Rozpatrz',
      text: pending.length === 1 ? `${pending[0].username} czeka na zatwierdzenie konta` : `${pending.length} ${plural(pending.length, 'konto czeka', 'konta czekają', 'kont czeka')} na zatwierdzenie`,
    })
    const expired = users.filter(u => userStatus(u) === 'awaiting_activation' && u.activation_expired)
    if (expired.length) items.push({
      key: 'expired', icon: Clock, tone: 'warn', tab: 'users', action: 'Wyślij nowy',
      text: `Link aktywacyjny wygasł: ${expired.map(u => u.username).join(', ')}`,
    })
    const awaiting = users.filter(u => userStatus(u) === 'awaiting_activation' && !u.activation_expired)
    if (awaiting.length) items.push({
      key: 'awaiting', icon: Mail, tone: 'info', tab: 'users', action: 'Pokaż',
      text: `Nieaktywowane konta: ${awaiting.map(u => u.username).join(', ')}`,
    })
    const nearLimit = subs.filter(s => !s.isAdmin && s.ai.limitUsd && s.ai.usedUsd / s.ai.limitUsd >= 0.8)
    if (nearLimit.length) items.push({
      key: 'ai-limit', icon: Bot, tone: 'warn', tab: 'ai', action: 'Sprawdź',
      text: `Blisko limitu AI: ${nearLimit.map(s => `${s.username} (${Math.round((s.ai.usedUsd / s.ai.limitUsd!) * 100)}%)`).join(', ')}`,
    })
    if (system && !system.integrations.smtp) items.push({
      key: 'smtp', icon: Mail, tone: 'bad', tab: 'integrations', action: 'Skonfiguruj',
      text: 'SMTP nie jest skonfigurowane — linki aktywacyjne trzeba przekazywać ręcznie',
    })
    if (system && !system.integrations.openrouter) items.push({
      key: 'openrouter', icon: Bot, tone: 'bad', tab: 'integrations', action: 'Skonfiguruj',
      text: 'Brak skonfigurowanego dostawcy AI — funkcje AI nie działają',
    })
    if (ping.state === 'slow' || ping.state === 'error') items.push({
      key: 'ping', icon: Gauge, tone: ping.state === 'error' ? 'bad' : 'warn', tab: 'system', action: 'System',
      text: ping.state === 'error' ? 'API nie odpowiada na sondę gotowości' : `API odpowiada wolno (${ping.ms} ms)`,
    })
    return items
  }, [users, subs, system, ping])

  // ── 30-day activity: registrations + AI calls on one axis ──
  const days = useMemo(() => {
    const regs = new Map(analytics?.registrations_30d.map(r => [r.day, r.count]) ?? [])
    const ops = new Map(ai?.daily.map(r => [r.day, r.ops]) ?? [])
    return Array.from({ length: 30 }, (_, i) => {
      const d = new Date(Date.now() - (29 - i) * 86_400_000).toISOString().slice(0, 10)
      return { day: d, label: `${d.slice(8, 10)}.${d.slice(5, 7)}`, Rejestracje: regs.get(d) ?? 0, 'Operacje AI': ops.get(d) ?? 0 }
    })
  }, [analytics, ai])

  // ── journal grouped by local day ──
  const journal = useMemo(() => {
    const groups: { key: string; items: ActivityEvent[] }[] = []
    for (const e of events.slice(0, 50)) {
      const k = dayKey(e.at)
      const last = groups[groups.length - 1]
      if (last && last.key === k) last.items.push(e)
      else groups.push({ key: k, items: [e] })
    }
    return groups
  }, [events])

  const funnel = analytics?.funnel
  const steps = funnel ? [
    { label: 'Zarejestrowane', value: funnel.registered },
    { label: 'Zatwierdzone', value: funnel.approved },
    { label: 'Aktywowane', value: funnel.activated },
    { label: 'Aktywne teraz', value: funnel.active },
  ] : []

  return (
    <div className="adm-overview">
      <AdminPanel
        className="adm-attention"
        title="Wymaga uwagi"
        aside={attention.length ? <span className="num">{attention.length}</span> : undefined}
        flush
      >
        {attention.length === 0 ? (
          <p className="adm-attention-clear"><CheckCircle2 size={18} /> Nic nie czeka. Konta, integracje i API są w porządku.</p>
        ) : (
          <ul className="adm-attention-list">
            {attention.map(({ key, icon: Icon, tone, text, tab, action }) => (
              <li key={key} className={`adm-attention-item adm-tone--${tone}`}>
                <span className="adm-attention-icon"><Icon size={15} /></span>
                <span className="adm-attention-text">{text}</span>
                <button type="button" className="btn-quiet" onClick={() => go(tab)}>{action}<ChevronRight size={14} /></button>
              </li>
            ))}
          </ul>
        )}
      </AdminPanel>

      <AdminPanel className="adm-funnel" title="Droga konta">
        {!funnel ? <AdminLoading /> : (
          <ol className="adm-route">
            {steps.map((s, i) => (
              <li key={s.label} className="adm-route-stop">
                <span className="adm-route-dot" aria-hidden="true" />
                <span className="adm-route-value num">{fmtNum(s.value)}</span>
                <span className="adm-route-label">{s.label}</span>
                {i > 0 && steps[i - 1].value > 0 && s.value <= steps[i - 1].value && (
                  <span className="adm-route-rate num" title="Odsetek z poprzedniego etapu">
                    {Math.round((s.value / steps[i - 1].value) * 100)}%
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
        {analytics && (
          <dl className="adm-facts adm-facts--row">
            <div><dt>Administratorzy</dt><dd className="num">{analytics.users.admins}</dd></div>
            <div><dt>Zablokowane</dt><dd className="num">{analytics.users.blocked}</dd></div>
            <div><dt>Podróży na konto</dt><dd className="num">{analytics.averages.travels_per_user.toLocaleString('pl-PL')}</dd></div>
            <div><dt>Zdjęć na konto</dt><dd className="num">{analytics.averages.photos_per_user.toLocaleString('pl-PL')}</dd></div>
          </dl>
        )}
      </AdminPanel>

      <AdminPanel
        className="adm-journal"
        title="Dziennik"
        aside={<span className="adm-hint">Logowanie: tylko ostatnie dla każdego konta</span>}
      >
        {loadingEvents ? <AdminLoading /> : journal.length === 0 ? <AdminEmpty>Brak zdarzeń.</AdminEmpty> : (
          <div className="adm-journal-days">
            {journal.map(g => (
              <section key={g.key} className="adm-journal-day">
                <h3>{dayHeading(g.key)}</h3>
                <ol>
                  {g.items.map((e, i) => {
                    const meta = EVENT[e.kind]
                    const Icon = meta.icon
                    return (
                      <li key={`${e.kind}-${e.at}-${i}`} className={`adm-journal-item adm-tone--${meta.tone}`}>
                        <time className="num" dateTime={e.at}>{fmtTime(e.at)}</time>
                        <span className="adm-journal-stop" aria-hidden="true"><Icon size={12} /></span>
                        <span className="adm-journal-text">
                          <strong>{e.username ?? 'usunięte konto'}</strong> {meta.text(e)}
                        </span>
                      </li>
                    )
                  })}
                </ol>
              </section>
            ))}
          </div>
        )}
      </AdminPanel>

      <div className="adm-overview-side">
        <AdminPanel
          title="Ostatnie 30 dni"
          aside={ai && analytics ? (
            <span className="adm-hint num">
              {fmtNum(analytics.registrations_30d.reduce((s, r) => s + r.count, 0))} rejestracji, {fmtNum(ai.daily.reduce((s, r) => s + r.ops, 0))} operacji AI
            </span>
          ) : undefined}
        >
          <div className="adm-chart" style={{ height: 180 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={days} margin={{ top: 4, right: 0, bottom: 0, left: -28 }} barCategoryGap={2}>
                <CartesianGrid vertical={false} {...gridStyle} />
                <XAxis dataKey="label" tick={axisStyle} tickLine={false} axisLine={false} interval={6} />
                <YAxis allowDecimals={false} tick={axisStyle} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={chartTooltipStyle} cursor={{ fill: 'var(--fill)' }} />
                <Bar dataKey="Operacje AI" stackId="a" fill={palette.seriesAt(0)} />
                <Bar dataKey="Rejestracje" stackId="a" fill={palette.seriesAt(1)} radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </AdminPanel>

        <AdminPanel title="Najaktywniejsze konta" flush>
          {!analytics ? <AdminLoading /> : (
            <table className="adm-table adm-table--compact">
              <thead><tr><th>Konto</th><th className="r">Podróże</th><th className="r">Zdjęcia</th></tr></thead>
              <tbody>
                {analytics.top_users.filter(u => u.travel_count || u.photo_count).slice(0, 6).map(u => (
                  <tr key={u.username}>
                    <td><span className="adm-avatar adm-avatar--xs">{u.username[0]?.toUpperCase()}</span>{u.username}</td>
                    <td className="r num">{fmtNum(u.travel_count)}</td>
                    <td className="r num">{fmtNum(u.photo_count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </AdminPanel>

        {ai && (
          <AdminPanel title="AI w tym miesiącu">
            <dl className="adm-facts adm-facts--row">
              <div><dt>Kredyty</dt><dd className="num">{formatAiCredits(ai.month.usd)}</dd></div>
              <div><dt>Operacje</dt><dd className="num">{fmtNum(ai.month.ops)}</dd></div>
              <div><dt>Koszt</dt><dd className="num">${ai.month.usd.toFixed(2)}</dd></div>
              <div><dt>Od początku</dt><dd className="num">{fmtNum(usdToAiCredits(ai.total.usd))} kr.</dd></div>
            </dl>
          </AdminPanel>
        )}
      </div>
    </div>
  )
}
