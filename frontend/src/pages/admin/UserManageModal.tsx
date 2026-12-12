import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  CheckCircle, Copy, KeyRound, Mail, RefreshCw, Send, ShieldCheck, LogOut,
  Ban, Unlock, Trash2, UserCog, Wand2, XCircle, Link2, Eye, EyeOff,
} from '../../components/icons/symbols'
import AppModal from '../../components/ui/AppModal'
import { adminApi } from '../../api/auth'
import { useAuthStore } from '../../stores/authStore'
import { locale, t } from '../../i18n'

export type UserStatus = 'pending' | 'awaiting_activation' | 'active' | 'blocked'

export interface AdminUser {
  id: number
  username: string
  email: string
  status?: UserStatus
  is_active: boolean
  is_approved: boolean
  is_admin: boolean
  data_owner_user_id?: number | null
  data_owner_username?: string | null
  created_at: string
  approved_at?: string | null
  activated_at?: string | null
  last_login_at?: string | null
  password_changed_at?: string | null
  activation_link?: string | null
  activation_expires_at?: string | null
  activation_expired?: boolean
  reset_link?: string | null
  reset_expires_at?: string | null
}

/** Result of an approve / resend / reset call — the link always comes back, the e-mail may not have. */
export interface LinkResult {
  email_sent: boolean
  email_error?: string | null
  link?: string
  activation_link?: string
  expires_at?: string | null
}

export const STATUS_LABEL: Record<UserStatus, { label: string; tone: string }> = {
  pending:             { label: 'oczekuje',          tone: 'amber' },
  awaiting_activation: { label: t('czeka na aktywację'), tone: 'blue' },
  active:              { label: 'aktywne',           tone: 'green' },
  blocked:             { label: 'zablokowane',       tone: 'red' },
}

export function userStatus(u: AdminUser): UserStatus {
  if (u.status) return u.status
  if (!u.is_approved) return 'pending'
  if (!u.is_active && !u.activated_at) return 'awaiting_activation'
  return u.is_active ? 'active' : 'blocked'
}

export function fmtDateTime(s?: string | null) {
  if (!s) return '—'
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return s
  return d.toLocaleString(locale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function errorText(err: any) {
  return err?.response?.data?.detail || err?.message || t('Wystąpił błąd')
}

function randomPassword() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, b => alphabet[b % alphabet.length]).join('')
}

/** A copyable link with its expiry and what happened to the e-mail. */
export function LinkBox({ label, link, expiresAt, expired, mail }: {
  label: string
  link: string
  expiresAt?: string | null
  expired?: boolean
  mail?: { sent: boolean; error?: string | null } | null
}) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = link; document.body.appendChild(ta); ta.select()
      document.execCommand('copy'); ta.remove()
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <div className={`admin-linkbox${expired ? ' admin-linkbox--expired' : ''}`}>
      <div className="admin-linkbox-head">
        <span className="admin-linkbox-label"><Link2 size={12} /> {label}</span>
        {expiresAt && (
          <span className="admin-linkbox-exp">{expired ? t('wygasł') : t('ważny do')} {fmtDateTime(expiresAt)}</span>
        )}
      </div>
      <div className="admin-linkbox-row">
        <input className="admin-linkbox-url" readOnly value={link} onFocus={e => e.currentTarget.select()} />
        <button type="button" className="admin-linkbox-copy" onClick={copy} title={t('Kopiuj link')}>
          {copied ? <><CheckCircle size={13} /> {t('Skopiowano')}</> : <><Copy size={13} /> {t('Kopiuj')}</>}
        </button>
      </div>
      {mail && (
        <p className={`admin-linkbox-mail admin-linkbox-mail--${mail.sent ? 'ok' : 'err'}`}>
          {mail.sent
            ? <><CheckCircle size={12} /> {t('Mail wysłany — link możesz też przekazać ręcznie.')}</>
            : <><XCircle size={12} /> {t('Mail nie został wysłany')}{mail.error ? ` (${mail.error})` : ''} {t('— skopiuj link i przekaż go ręcznie.')}</>}
        </p>
      )}
    </div>
  )
}

export default function UserManageModal({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const qc = useQueryClient()
  const { userId: myId } = useAuthStore()
  const isSelf = user.id === myId
  const status = userStatus(user)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const [activationMail, setActivationMail] = useState<LinkResult | null>(null)
  const [resetMail, setResetMail] = useState<LinkResult | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [setPasswordDone, setSetPasswordDone] = useState<string | null>(null)
  const [profile, setProfile] = useState({ username: user.username, email: user.email, is_admin: user.is_admin })
  const [confirmDelete, setConfirmDelete] = useState(false)

  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] })
  const ok = (text: string) => setNotice({ ok: true, text })
  const fail = (err: unknown) => setNotice({ ok: false, text: errorText(err) })

  const activation = useMutation({
    mutationFn: ({ send, regenerate }: { send: boolean; regenerate: boolean }) => adminApi.activationLink(user.id, send, regenerate),
    onSuccess: (data: LinkResult, vars) => {
      setActivationMail(vars.send ? data : null)
      setNotice(null)
      if (!vars.send) ok(vars.regenerate ? t('Wygenerowano nowy link — poprzedni przestał działać.') : t('Link gotowy do skopiowania.'))
      refresh()
    },
    onError: fail,
  })
  const activateNow = useMutation({
    mutationFn: () => adminApi.activateUser(user.id),
    onSuccess: () => { ok(t('Konto aktywowane ręcznie — użytkownik może się zalogować swoim hasłem.')); refresh() },
    onError: fail,
  })
  const reset = useMutation({
    mutationFn: (send: boolean) => adminApi.passwordReset(user.id, send),
    onSuccess: (data: LinkResult, send) => {
      setResetMail(send ? data : null)
      setNotice(null)
      if (!send) ok(t('Link do zmiany hasła gotowy — działa jednorazowo przez 24 h.'))
      refresh()
    },
    onError: fail,
  })
  const cancelReset = useMutation({
    mutationFn: () => adminApi.cancelPasswordReset(user.id),
    onSuccess: () => { setResetMail(null); ok(t('Link do zmiany hasła unieważniony.')); refresh() },
    onError: fail,
  })
  const setPassword = useMutation({
    mutationFn: (password: string) => adminApi.setPassword(user.id, password),
    onSuccess: (_, password) => {
      setSetPasswordDone(password)
      setNewPassword('')
      ok(isSelf ? t('Hasło zmienione. Zaloguj się ponownie nowym hasłem.') : t('Hasło ustawione, wszystkie sesje użytkownika wylogowane.'))
      refresh()
    },
    onError: fail,
  })
  const revoke = useMutation({
    mutationFn: () => adminApi.revokeSessions(user.id),
    onSuccess: () => ok(isSelf ? t('Wylogowano wszystkie sesje — także tę.') : t('Użytkownik został wylogowany ze wszystkich urządzeń.')),
    onError: fail,
  })
  const saveProfile = useMutation({
    mutationFn: () => adminApi.updateUser(user.id, profile),
    onSuccess: () => { ok(t('Dane konta zapisane.')); refresh() },
    onError: fail,
  })
  const block = useMutation({
    mutationFn: () => (status === 'blocked' ? adminApi.unblock(user.id) : adminApi.block(user.id)),
    onSuccess: () => { ok(status === 'blocked' ? t('Konto odblokowane.') : t('Konto zablokowane.')); refresh() },
    onError: fail,
  })
  const remove = useMutation({
    mutationFn: () => adminApi.deleteUser(user.id),
    onSuccess: () => { refresh(); onClose() },
    onError: fail,
  })

  const profileDirty = profile.username !== user.username || profile.email !== user.email || profile.is_admin !== user.is_admin
  const statusInfo = STATUS_LABEL[status]

  return (
    <AppModal
      onClose={onClose}
      title={user.username}
      subtitle={user.email}
      icon={<UserCog size={18} />}
      maxWidth={640}
    >
      <div className="admin-um">
        <div className="admin-um-facts">
          <span className={`admin-badge admin-badge--${statusInfo.tone}`}>{statusInfo.label}</span>
          {user.is_admin && <span className="admin-badge admin-badge--blue">{t('admin')}</span>}
          <dl>
            <div><dt>{t('Rejestracja')}</dt><dd>{fmtDateTime(user.created_at)}</dd></div>
            <div><dt>{t('Zatwierdzone')}</dt><dd>{fmtDateTime(user.approved_at)}</dd></div>
            <div><dt>{t('Aktywowane')}</dt><dd>{fmtDateTime(user.activated_at)}</dd></div>
            <div><dt>{t('Ostatnie logowanie')}</dt><dd>{fmtDateTime(user.last_login_at)}</dd></div>
            <div><dt>{t('Zmiana hasła')}</dt><dd>{fmtDateTime(user.password_changed_at)}</dd></div>
          </dl>
        </div>

        {notice && (
          <div className={`admin-um-notice admin-um-notice--${notice.ok ? 'ok' : 'err'}`}>
            {notice.ok ? <CheckCircle size={14} /> : <XCircle size={14} />} {notice.text}
          </div>
        )}

        {/* ── Activation ── */}
        {status === 'awaiting_activation' && (
          <section className="admin-um-section">
            <h4><Mail size={14} /> {t('Aktywacja konta')}</h4>
            <p className="admin-um-hint">
              {t('Konto jest zatwierdzone, ale użytkownik jeszcze nie kliknął linku. Jeśli mail nie dotarł — skopiuj link i wyślij go innym kanałem albo aktywuj konto ręcznie.')}
            </p>
            {user.activation_link ? (
              <LinkBox label={t('Link aktywacyjny')} link={user.activation_link}
                expiresAt={user.activation_expires_at} expired={user.activation_expired}
                mail={activationMail ? { sent: activationMail.email_sent, error: activationMail.email_error } : null} />
            ) : (
              <p className="admin-um-hint">{t('Brak aktywnego linku — wygeneruj nowy.')}</p>
            )}
            <div className="admin-um-actions">
              <button className="btn" disabled={activation.isPending}
                onClick={() => activation.mutate({ send: true, regenerate: !!user.activation_expired })}>
                <Send size={13} /> {t('Wyślij mail ponownie')}
              </button>
              <button className="btn" disabled={activation.isPending}
                onClick={() => activation.mutate({ send: false, regenerate: true })}>
                <RefreshCw size={13} /> {t('Nowy link')}
              </button>
              <button className="btn" disabled={activateNow.isPending} onClick={() => activateNow.mutate()}>
                <ShieldCheck size={13} /> {t('Aktywuj ręcznie')}
              </button>
            </div>
          </section>
        )}

        {/* ── Password ── */}
        {status !== 'pending' && (
          <section className="admin-um-section">
            <h4><KeyRound size={14} /> {t('Hasło')}</h4>
            <p className="admin-um-hint">
              {t('Link pozwala użytkownikowi samemu ustawić nowe hasło (jednorazowy, ważny 24 h). Możesz go wysłać mailem albo skopiować. Zmiana hasła wylogowuje wszystkie sesje')}{status === 'awaiting_activation' ? t(', a użycie linku aktywuje konto') : ''}.
            </p>
            {user.reset_link && (
              <LinkBox label={t('Link do zmiany hasła')} link={user.reset_link} expiresAt={user.reset_expires_at}
                mail={resetMail ? { sent: resetMail.email_sent, error: resetMail.email_error } : null} />
            )}
            <div className="admin-um-actions">
              <button className="btn" disabled={reset.isPending} onClick={() => reset.mutate(true)}>
                <Send size={13} /> {t('Wyślij link resetu')}
              </button>
              <button className="btn" disabled={reset.isPending} onClick={() => reset.mutate(false)}>
                <Link2 size={13} /> {user.reset_link ? t('Nowy link') : t('Wygeneruj link')}
              </button>
              {user.reset_link && (
                <button className="btn" disabled={cancelReset.isPending} onClick={() => cancelReset.mutate()}>
                  <XCircle size={13} /> {t('Unieważnij link')}
                </button>
              )}
            </div>

            <form className="admin-um-password" onSubmit={e => { e.preventDefault(); if (newPassword.length >= 6) setPassword.mutate(newPassword) }}>
              <label className="admin-field-label">{t('Ustaw hasło ręcznie')}</label>
              <div className="admin-um-password-row">
                <div className="admin-um-password-input">
                  <input className="admin-input" type={showPassword ? 'text' : 'password'} value={newPassword}
                    onChange={e => { setNewPassword(e.target.value); setSetPasswordDone(null) }}
                    placeholder={t('min. 6 znaków')} autoComplete="new-password" />
                  <button type="button" onClick={() => setShowPassword(v => !v)} aria-label={t('Pokaż hasło')}>
                    {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                <button type="button" className="btn" title={t('Wylosuj hasło')}
                  onClick={() => { setNewPassword(randomPassword()); setShowPassword(true); setSetPasswordDone(null) }}>
                  <Wand2 size={13} /> {t('Losuj')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={newPassword.length < 6 || setPassword.isPending}>
                  {setPassword.isPending ? t('Zapisywanie…') : t('Ustaw')}
                </button>
              </div>
              {setPasswordDone && (
                <LinkBox label={t('Nowe hasło — przekaż je użytkownikowi')} link={setPasswordDone} />
              )}
            </form>
          </section>
        )}

        {/* ── Profile ── */}
        <section className="admin-um-section">
          <h4><UserCog size={14} /> {t('Dane konta')}</h4>
          <div className="admin-um-grid">
            <div className="admin-field">
              <label className="admin-field-label">{t('Nazwa użytkownika')}</label>
              <input className="admin-input" value={profile.username} onChange={e => setProfile(p => ({ ...p, username: e.target.value }))} />
            </div>
            <div className="admin-field">
              <label className="admin-field-label">{t('Email')}</label>
              <input className="admin-input" type="email" value={profile.email} onChange={e => setProfile(p => ({ ...p, email: e.target.value }))} />
            </div>
          </div>
          <label className="admin-um-check">
            <input type="checkbox" checked={profile.is_admin} disabled={isSelf}
              onChange={e => setProfile(p => ({ ...p, is_admin: e.target.checked }))} />
            {t('Administrator')} {isSelf && <span className="admin-um-hint">{t('(nie możesz odebrać sobie uprawnień)')}</span>}
          </label>
          <div className="admin-um-actions">
            <button className="btn btn-primary" disabled={!profileDirty || saveProfile.isPending} onClick={() => saveProfile.mutate()}>
              {saveProfile.isPending ? t('Zapisywanie…') : t('Zapisz dane')}
            </button>
          </div>
        </section>

        {/* ── Access ── */}
        <section className="admin-um-section">
          <h4><ShieldCheck size={14} /> {t('Dostęp')}</h4>
          <div className="admin-um-actions">
            {status !== 'pending' && (
              <button className="btn" disabled={revoke.isPending} onClick={() => revoke.mutate()}>
                <LogOut size={13} /> {t('Wyloguj ze wszystkich urządzeń')}
              </button>
            )}
            {!isSelf && (status === 'active' || status === 'blocked') && (
              <button className={`btn-admin-action btn-admin-action--${status === 'blocked' ? 'green' : 'red'}`}
                disabled={block.isPending} onClick={() => block.mutate()}>
                {status === 'blocked' ? <><Unlock size={12} /> {t('Odblokuj')}</> : <><Ban size={12} /> {t('Zablokuj')}</>}
              </button>
            )}
            {!isSelf && !user.is_admin && (confirmDelete ? (
              <div className="admin-confirm-row">
                <span className="admin-confirm-text">{t('Usunąć konto i wszystkie dane?')}</span>
                <button onClick={() => remove.mutate()} disabled={remove.isPending} className="admin-confirm-yes">{remove.isPending ? '…' : t('Usuń')}</button>
                <button onClick={() => setConfirmDelete(false)} className="admin-confirm-no">{t('Anuluj')}</button>
              </div>
            ) : (
              <button className="btn-admin-action btn-admin-action--red" onClick={() => setConfirmDelete(true)}>
                <Trash2 size={12} /> {t('Usuń konto')}
              </button>
            ))}
          </div>
        </section>
      </div>
    </AppModal>
  )
}
