import { Fragment, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  CheckCircle, XCircle, ChevronDown, KeyRound, Link2, Unlink, Copy, Check,
} from 'lucide-react'
import { adminApi } from '../../api/auth'
import { useInstance } from '../../hooks/useInstance'
import AdminPanel, { AdminEmpty, AdminLoading } from './AdminPanel'
import InvitesPanel from './InvitesPanel'
import UserManageModal, {
  LinkBox, STATUS_LABEL, fmtDateTime, userStatus, type AdminUser, type LinkResult, type UserStatus,
} from './UserManageModal'
import {
  fmtAgo, fmtBytes, fmtDate, fmtNum, fmtUsd,
  useAdminUserStats, useAdminUsers,
  type UserStats,
} from './adminData'
import FilterBar, { FilterPill, FilterSearch } from '../../components/ui/FilterBar'

type Filter = 'all' | UserStatus | 'admin'
type Sort = 'login' | 'created' | 'travels' | 'photos' | 'storage' | 'ai' | 'name'

const SORTS: { id: Sort; label: string }[] = [
  { id: 'login', label: 'Ostatnie logowanie' },
  { id: 'created', label: 'Data rejestracji' },
  { id: 'travels', label: 'Liczba podróży' },
  { id: 'photos', label: 'Liczba zdjęć' },
  { id: 'storage', label: 'Zajęty dysk' },
  { id: 'ai', label: 'Zużycie AI' },
  { id: 'name', label: 'Nazwa' },
]

const STATUS_ORDER: Record<UserStatus, number> = { pending: 0, awaiting_activation: 1, active: 2, blocked: 3 }

export default function UsersTab() {
  const qc = useQueryClient()
  const { data: users = [], isLoading } = useAdminUsers()
  const { data: stats = [] } = useAdminUserStats()
  const { data: instance } = useInstance()
  const hasAi = instance?.modules?.ai ?? false
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('login')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const [manageId, setManageId] = useState<number | null>(null)
  const [approved, setApproved] = useState<Record<number, LinkResult>>({})

  const statsBy = useMemo(() => new Map(stats.map(s => [s.userId, s])), [stats])

  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] })
  const approve = useMutation({
    mutationFn: (id: number) => adminApi.approve(id),
    onSuccess: (data: LinkResult, id) => { setApproved(p => ({ ...p, [id]: data })); setOpen(id); refresh() },
  })
  const reject = useMutation({ mutationFn: (id: number) => adminApi.reject(id), onSuccess: refresh })

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: users.length, pending: 0, awaiting_activation: 0, active: 0, blocked: 0, admin: 0 }
    for (const u of users) { c[userStatus(u)]++; if (u.is_admin) c.admin++ }
    return c
  }, [users])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = users.filter(u =>
      (filter === 'all' || (filter === 'admin' ? u.is_admin : userStatus(u) === filter)) &&
      (!q || u.username.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)),
    )
    const num = (u: AdminUser, f: (s: UserStats) => number) => { const s = statsBy.get(u.id); return s ? f(s) : 0 }
    const cmp: Record<Sort, (a: AdminUser, b: AdminUser) => number> = {
      login: (a, b) => (b.last_login_at ?? '').localeCompare(a.last_login_at ?? ''),
      created: (a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''),
      travels: (a, b) => num(b, s => s.travels) - num(a, s => s.travels),
      photos: (a, b) => num(b, s => s.photos) - num(a, s => s.photos),
      storage: (a, b) => num(b, s => s.storageBytes) - num(a, s => s.storageBytes),
      ai: (a, b) => num(b, s => s.ai.monthUsd) - num(a, s => s.ai.monthUsd),
      name: (a, b) => a.username.localeCompare(b.username, 'pl'),
    }
    // Accounts that wait for a decision always float to the top.
    return list.sort((a, b) => Math.min(STATUS_ORDER[userStatus(a)], 1) - Math.min(STATUS_ORDER[userStatus(b)], 1) || cmp[sort](a, b))
  }, [users, filter, query, sort, statsBy])

  const chips: { id: Filter; label: string }[] = [
    { id: 'all', label: 'Wszystkie' },
    { id: 'pending', label: 'Do zatwierdzenia' },
    { id: 'awaiting_activation', label: 'Do aktywacji' },
    { id: 'active', label: 'Aktywne' },
    { id: 'blocked', label: 'Zablokowane' },
    { id: 'admin', label: 'Administratorzy' },
  ]

  const managed = manageId !== null ? users.find(u => u.id === manageId) : null

  return (
    <div className="adm-stack">
      {instance?.mode === 'household' && <InvitesPanel />}
      <div className="reg-toolbar">
        <div className="reg-chips" role="tablist" aria-label="Status konta">
          {chips.filter(c => c.id === 'all' || counts[c.id] > 0).map(c => (
            <button key={c.id} type="button" role="tab" className="reg-chip" aria-selected={filter === c.id} onClick={() => setFilter(c.id)}>
              {c.label} <span className="num">{counts[c.id]}</span>
            </button>
          ))}
        </div>
        <FilterBar
          className="reg-filters"
          lead={<FilterSearch value={query} onChange={setQuery} placeholder="Nazwa lub email" />}
          trail={
            <FilterPill label="Sortowanie" icon="statistics" value={sort} allLabel="Domyślne"
              options={SORTS.filter(s => s.id !== 'ai' || hasAi).map(s => ({ value: s.id, label: s.label }))}
              onChange={v => setSort((v || SORTS[0].id) as Sort)} />
          }
          activeCount={query ? 1 : 0}
          onReset={() => setQuery('')}
        />
      </div>

      <AdminPanel title="Konta" aside={<span className="adm-hint num">{rows.length} z {users.length}</span>} flush>
        {isLoading ? <AdminLoading /> : rows.length === 0 ? (
          <AdminEmpty>Żadne konto nie pasuje do filtra{query ? ` „${query}”` : ''}.</AdminEmpty>
        ) : (
          <div className="adm-table-scroll">
            <table className="adm-table adm-users">
              <thead>
                <tr>
                  <th>Konto</th>
                  <th>Status</th>
                  {hasAi && <th className="r">AI w miesiącu</th>}
                  <th className="r">Podróże</th>
                  <th className="r">Zdjęcia</th>
                  <th className="r">Dysk</th>
                  <th>Ostatnie logowanie</th>
                  <th aria-label="Akcje" />
                </tr>
              </thead>
              <tbody>
                {rows.map(u => {
                  const st = userStatus(u)
                  const s = statsBy.get(u.id)
                  const isOpen = open === u.id
                  return (
                    <Fragment key={u.id}>
                      <tr className={`adm-user-row${isOpen ? ' is-open' : ''}${st === 'pending' ? ' is-pending' : ''}`}
                        onClick={() => setOpen(isOpen ? null : u.id)}>
                        <td>
                          <div className="adm-user">
                            <span className="adm-avatar">{u.username[0]?.toUpperCase()}</span>
                            <span className="adm-user-names">
                              <strong>{u.username}{u.is_admin && <span className="adm-tag">admin</span>}</strong>
                              <span>{u.email}</span>
                            </span>
                          </div>
                        </td>
                        <td><StatusBadge status={st} /></td>
                        {hasAi && <td className="r num">{s ? fmtUsd(s.ai.monthUsd) : '—'}</td>}
                        <td className="r num">{s ? fmtNum(s.travels) : '—'}</td>
                        <td className="r num">{s ? fmtNum(s.photos) : '—'}</td>
                        <td className="r num">{s ? fmtBytes(s.storageBytes) : '—'}</td>
                        <td className="adm-muted" title={fmtDateTime(u.last_login_at)}>{u.last_login_at ? fmtAgo(u.last_login_at) : 'nigdy'}</td>
                        <td className="r" onClick={e => e.stopPropagation()}>
                          {st === 'pending' ? (
                            <div className="adm-row-actions">
                              <button type="button" className="adm-btn adm-btn--ok" disabled={approve.isPending} onClick={() => approve.mutate(u.id)}>
                                <CheckCircle size={13} /> Zatwierdź
                              </button>
                              <button type="button" className="adm-btn adm-btn--bad" disabled={reject.isPending} onClick={() => reject.mutate(u.id)}>
                                <XCircle size={13} /> Odrzuć
                              </button>
                            </div>
                          ) : (
                            <button type="button" className="icon-btn" aria-expanded={isOpen} aria-label={isOpen ? 'Zwiń szczegóły' : 'Pokaż szczegóły'}
                              onClick={() => setOpen(isOpen ? null : u.id)}>
                              <ChevronDown size={16} className={isOpen ? 'adm-rot' : undefined} />
                            </button>
                          )}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="adm-user-detail-row">
                          <td colSpan={hasAi ? 8 : 7}>
                            <UserDetail user={u} users={users} stats={s} hasAi={hasAi} approved={approved[u.id]} onManage={() => setManageId(u.id)} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </AdminPanel>

      {managed && <UserManageModal key={managed.id} user={managed} onClose={() => setManageId(null)} />}
    </div>
  )
}

function StatusBadge({ status }: { status: UserStatus }) {
  const s = STATUS_LABEL[status]
  return <span className={`adm-status adm-status--${s.tone}`}>{s.label}</span>
}

function UserDetail({ user, users, stats, hasAi, approved, onManage }: {
  user: AdminUser
  users: AdminUser[]
  stats?: UserStats
  hasAi: boolean
  approved?: LinkResult
  onManage: () => void
}) {
  const st = userStatus(user)
  const timeline: [string, string | null | undefined][] = [
    ['Rejestracja', user.created_at],
    ['Zatwierdzenie', user.approved_at],
    ['Aktywacja', user.activated_at],
    ['Ostatnie logowanie', user.last_login_at],
    ['Zmiana hasła', user.password_changed_at],
  ]

  return (
    <div className="adm-detail">
      <section className="adm-detail-block">
        <h3>Historia konta</h3>
        <ol className="adm-detail-timeline">
          {timeline.map(([label, at]) => (
            <li key={label} className={at ? 'is-done' : undefined}>
              <span>{label}</span>
              <span className="num">{at ? fmtDateTime(at) : '—'}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="adm-detail-block">
        <h3>Dane w aplikacji</h3>
        {stats ? (
          <dl className="adm-facts adm-facts--grid">
            <div><dt>Podróże</dt><dd className="num">{fmtNum(stats.travels)}</dd></div>
            <div><dt>Kraje</dt><dd className="num">{fmtNum(stats.countries)}</dd></div>
            <div><dt>Zdjęcia</dt><dd className="num">{fmtNum(stats.photos)}</dd></div>
            <div><dt>Przejazdy</dt><dd className="num">{fmtNum(stats.transports)}</dd></div>
            <div><dt>Wydatki</dt><dd className="num">{fmtNum(stats.expenses)}</dd></div>
            <div><dt>Pamiątki</dt><dd className="num">{fmtNum(stats.souvenirs)}</dd></div>
            <div><dt>Plany</dt><dd className="num">{fmtNum(stats.plans)}</dd></div>
          </dl>
        ) : <AdminLoading />}
        {stats?.lastTravelStart && <p className="adm-hint">Najnowsza podróż zaczyna się {fmtDate(stats.lastTravelStart)}</p>}
      </section>

      <section className="adm-detail-block">
        <h3>Pliki na dysku</h3>
        {stats ? (
          <dl className="adm-facts adm-facts--list">
            <div><dt>Zdjęcia i załączniki</dt><dd className="num">{fmtBytes(stats.storage.images)}</dd></div>
            <div><dt>Ślady GPX</dt><dd className="num">{fmtBytes(stats.storage.gpx)}</dd></div>
            <div><dt>Modele 3D</dt><dd className="num">{fmtBytes(stats.storage.models3d)}</dd></div>
            <div className="is-total"><dt>Razem</dt><dd className="num">{fmtBytes(stats.storageBytes)}</dd></div>
          </dl>
        ) : <AdminLoading />}
      </section>

      {hasAi && stats && (
        <section className="adm-detail-block">
          <h3>Koszt AI</h3>
          <dl className="adm-facts adm-facts--list">
            <div><dt>W tym miesiącu</dt><dd className="num">{fmtUsd(stats.ai.monthUsd)}, operacje: {fmtNum(stats.ai.monthOps)}</dd></div>
            <div><dt>Od początku</dt><dd className="num">{fmtUsd(stats.ai.totalUsd)}</dd></div>
            <div><dt>Ostatnio</dt><dd>{stats.ai.lastAt ? fmtAgo(stats.ai.lastAt) : 'nigdy'}</dd></div>
          </dl>
        </section>
      )}
      <DataLinkEditor user={user} users={users} />

      {(approved?.activation_link || user.activation_link || user.reset_link) && (
        <section className="adm-detail-block adm-detail-block--wide">
          <h3>Linki do przekazania</h3>
          {approved?.activation_link ? (
            <LinkBox label="Link aktywacyjny" link={approved.activation_link} mail={{ sent: approved.email_sent, error: approved.email_error }} />
          ) : user.activation_link && (
            <LinkBox label="Link aktywacyjny" link={user.activation_link} expiresAt={user.activation_expires_at} expired={user.activation_expired} />
          )}
          {user.reset_link && <LinkBox label="Link do zmiany hasła" link={user.reset_link} expiresAt={user.reset_expires_at} />}
        </section>
      )}

      <footer className="adm-detail-foot">
        <CopyEmail email={user.email} />
        {st !== 'pending' && (
          <button type="button" className="btn-primary" onClick={onManage}>
            <KeyRound size={14} /> Zarządzaj kontem
          </button>
        )}
      </footer>
    </div>
  )
}

function CopyEmail({ email }: { email: string }) {
  const [done, setDone] = useState(false)
  return (
    <button type="button" className="btn-quiet" onClick={() => {
      navigator.clipboard.writeText(email).then(() => { setDone(true); setTimeout(() => setDone(false), 1500) }).catch(() => window.prompt('Email:', email))
    }}>
      {done ? <Check size={14} /> : <Copy size={14} />} {done ? 'Skopiowano' : 'Kopiuj email'}
    </button>
  )
}

function DataLinkEditor({ user, users }: { user: AdminUser; users: AdminUser[] }) {
  const qc = useQueryClient()
  const [target, setTarget] = useState(String(user.data_owner_user_id ?? ''))
  const done = () => qc.invalidateQueries({ queryKey: ['admin', 'users'] })
  const link = useMutation({ mutationFn: () => adminApi.linkAccount(user.id, Number(target)), onSuccess: done })
  const unlink = useMutation({ mutationFn: () => adminApi.unlinkAccount(user.id), onSuccess: () => { setTarget(''); done() } })

  return (
    <section className="adm-detail-block">
      <h3>Wspólne dane</h3>
      <p className="adm-hint">
        {user.data_owner_username
          ? <>To konto widzi i edytuje podróże konta <strong>{user.data_owner_username}</strong>.</>
          : 'Konto ma własne podróże. Połącz je z innym, by oba pracowały na tych samych danych.'}
      </p>
      <div className="adm-form-row">
        <label className="field">
          <span className="field-label">Dane konta</span>
          <select className="field-select" value={target} onChange={e => setTarget(e.target.value)}>
            <option value="">własne dane</option>
            {users.filter(o => o.id !== user.id).map(o => <option key={o.id} value={o.id}>{o.username}</option>)}
          </select>
        </label>
        <button type="button" className="btn-secondary" disabled={!target || target === String(user.data_owner_user_id ?? '') || link.isPending} onClick={() => link.mutate()}>
          <Link2 size={14} /> Połącz
        </button>
        {user.data_owner_user_id && (
          <button type="button" className="btn-quiet" disabled={unlink.isPending} onClick={() => unlink.mutate()}>
            <Unlink size={14} /> Odłącz
          </button>
        )}
      </div>
    </section>
  )
}
