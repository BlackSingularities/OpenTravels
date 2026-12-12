import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { authApi } from '../api/auth'
import { instanceApi, type SetupBody } from '../api/instance'
import BrandLogo from '../components/brand/BrandLogo'
import { BASE_PATH } from '../config/env'
import { queryKeys } from '../config/queryKeys'
import ChoiceCards from '../features/instance/ChoiceCards'
import ModuleSwitches from '../features/instance/ModuleSwitches'
import { ACCESS, CURRENCY_CHOICES, MODES, TIMEZONES, browserTimezone, errorText } from '../features/instance/options'
import { useInstance } from '../hooks/useInstance'
import { lang, setLang, t } from '../i18n'
import { useAuthStore } from '../stores/authStore'
import AiProvidersSettings from './admin/AiProvidersSettings'
import { BackupFields } from './admin/InstanceTab'
import { SmtpSettings } from './admin/IntegrationsTab'
import LibraryTab from './admin/LibraryTab'

const DRAFT_KEY = 'setup_draft'
const ESSENTIAL = [t('Język i czas'), t('Osoby'), t('Dostęp'), t('Konto')]
const STEPS = [...ESSENTIAL, t('Zdjęcia i trasy'), t('AI'), t('Poczta'), t('Kopie')]

type Draft = Omit<SetupBody, 'password' | 'language'>

const emptyDraft = (): Draft => ({
  username: '', email: '', mode: 'solo', access: 'lan', timezone: browserTimezone(), currency: lang === 'pl' ? 'PLN' : 'EUR',
  baseUrl: window.location.origin + BASE_PATH.replace(/\/$/, ''),
})

/**
 * First run. The first four steps create the installation in one request; the
 * rest are ordinary settings, each saved at once, so they can be skipped or
 * finished after a reload.
 */
export default function SetupPage() {
  const { data: instance } = useInstance()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const created = instance ? !instance.setupRequired : false
  const [step, setStep] = useState(0)
  useEffect(() => { if (created) setStep(s => Math.max(s, ESSENTIAL.length)) }, [created])

  const finish = useMutation({
    mutationFn: instanceApi.complete,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['instance'] })
      navigate('/dashboard', { replace: true })
    },
  })
  const last = step === STEPS.length - 1

  return (
    <main className="setup">
      <header className="setup-head">
        <BrandLogo />
        <ol className="setup-steps" aria-label={t('Kroki konfiguracji')}>
          {STEPS.map((name, i) => (
            <li key={name} aria-current={i === step ? 'step' : undefined} className={i < step ? 'is-done' : undefined}>{name}</li>
          ))}
        </ol>
      </header>
      <section className="setup-card">
        {step < ESSENTIAL.length
          ? <Essentials step={step} setStep={setStep} />
          : <Optional step={step - ESSENTIAL.length} last={last} busy={finish.isPending}
              onNext={() => last ? finish.mutate() : setStep(step + 1)}
              onBack={step > ESSENTIAL.length ? () => setStep(step - 1) : undefined} />}
      </section>
    </main>
  )
}

function Essentials({ step, setStep }: { step: number; setStep: (step: number) => void }) {
  const qc = useQueryClient()
  const { setToken, setUserInfo } = useAuthStore()
  const [draft, setDraft] = useState<Draft>(() => {
    try { return { ...emptyDraft(), ...JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? '{}') } } catch { return emptyDraft() }
  })
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [problem, setProblem] = useState('')
  const minimum = draft.access === 'internet' ? 10 : 6

  const set = (patch: Partial<Draft>) => {
    const next = { ...draft, ...patch }
    // Changing the language reloads the page; the answers stay.
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(next))
    setDraft(next)
  }

  const create = useMutation({
    mutationFn: () => instanceApi.setup({ ...draft, password, language: lang }),
    onSuccess: async data => {
      sessionStorage.removeItem(DRAFT_KEY)
      setToken(data.access_token)
      const me = await authApi.me()
      setUserInfo({ username: me.username, isAdmin: me.is_admin, userId: me.id })
      await qc.invalidateQueries({ queryKey: ['instance'] })
    },
    onError: err => setProblem(errorText(err, t('Nie udało się zapisać konfiguracji.'))),
  })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setProblem('')
    if (step === 2 && draft.access === 'internet' && !draft.baseUrl.trim().startsWith('https://')) {
      return setProblem(t('Dostęp z internetu wymaga adresu https://'))
    }
    if (step < ESSENTIAL.length - 1) return setStep(step + 1)
    if (password !== repeat) return setProblem(t('Hasła nie są takie same.'))
    create.mutate()
  }

  return (
    <form className="adm-form" onSubmit={submit}>
      {step === 0 && <>
        <h1>{t('Skonfiguruj aplikację')}</h1>
        <p className="setup-lead">{t('Zajmie to kilka minut. Wszystko oprócz konta możesz później zmienić w panelu administratora.')}</p>
        <div className="adm-form-grid">
          <label className="field"><span className="field-label">{t('Język')}</span>
            <select value={lang} onChange={e => setLang(e.target.value as 'pl' | 'en')}>
              <option value="pl">{t('Polski')}</option><option value="en">{t('English')}</option>
            </select>
          </label>
          <label className="field"><span className="field-label">{t('Strefa czasowa domu')}</span>
            <select value={draft.timezone} onChange={e => set({ timezone: e.target.value })}>
              {TIMEZONES.map(z => <option key={z}>{z}</option>)}
            </select>
            <span className="field-hint">{t('Według niej odczytywany jest czas zdjęć bez lokalizacji.')}</span>
          </label>
          <label className="field"><span className="field-label">{t('Waluta główna')}</span>
            <select value={draft.currency} onChange={e => set({ currency: e.target.value })}>
              {CURRENCY_CHOICES.map(c => <option key={c}>{c}</option>)}
            </select>
            <span className="field-hint">{t('W niej liczone są wszystkie sumy. Ceny w innych walutach przeliczają się po kursie z dnia zakupu.')}</span>
          </label>
        </div>
      </>}
      {step === 1 && <>
        <h1>{t('Kto będzie korzystać?')}</h1>
        <ChoiceCards label={t('Kto korzysta')} value={draft.mode} options={MODES} onChange={mode => set({ mode })} />
      </>}
      {step === 2 && <>
        <h1>{t('Skąd będziesz otwierać aplikację?')}</h1>
        <ChoiceCards label={t('Dostęp')} value={draft.access} options={ACCESS} onChange={access => set({ access })} />
        <label className="field"><span className="field-label">{t('Adres aplikacji')}</span>
          <input type="url" required value={draft.baseUrl} onChange={e => set({ baseUrl: e.target.value })} />
          <span className="field-hint">{t('Taki adres trafi do linków w wiadomościach i na telefon. Aplikacja nie konfiguruje sieci ani VPN.')}</span>
        </label>
      </>}
      {step === 3 && <>
        <h1>{t('Konto administratora')}</h1>
        <div className="adm-form-grid">
          <label className="field"><span className="field-label">{t('Nazwa użytkownika')}</span>
            <input required minLength={2} autoComplete="username" value={draft.username} onChange={e => set({ username: e.target.value })} /></label>
          <label className="field"><span className="field-label">{t('Adres e-mail')}</span>
            <input required type="email" autoComplete="email" value={draft.email} onChange={e => set({ email: e.target.value })} /></label>
          <label className="field"><span className="field-label">{t('Hasło (min. {n} znaków)', { n: minimum })}</span>
            <input required type="password" minLength={minimum} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
          <label className="field"><span className="field-label">{t('Powtórz hasło')}</span>
            <input required type="password" autoComplete="new-password" value={repeat} onChange={e => setRepeat(e.target.value)} /></label>
        </div>
      </>}
      {problem && <p className="adm-notice adm-notice--bad" role="alert">{problem}</p>}
      <footer className="setup-foot">
        {step > 0 && <button type="button" className="btn-secondary" onClick={() => setStep(step - 1)}>{t('Wstecz')}</button>}
        <button type="submit" className="btn-primary" disabled={create.isPending}>
          {step === ESSENTIAL.length - 1 ? t('Utwórz konto') : t('Dalej')}
        </button>
      </footer>
    </form>
  )
}

function Optional({ step, last, busy, onNext, onBack }: {
  step: number; last: boolean; busy: boolean; onNext: () => void; onBack?: () => void
}) {
  const { data: modules = [] } = useQuery({ queryKey: queryKeys.modules(), queryFn: instanceApi.modules })
  const { data: settings } = useQuery({ queryKey: queryKeys.instanceSettings(), queryFn: instanceApi.settings })
  const on = (id: string) => modules.some(m => m.id === id && m.enabled)
  return (
    <div className="adm-form">
      {step === 0 && <>
        <h1>{t('Zdjęcia, trasy i telefon')}</h1>
        <ModuleSwitches only={['photo_upload', 'library', 'recorder', 'mobile']} />
        {on('library') && <LibraryTab />}
      </>}
      {step === 1 && <>
        <h1>{t('Sztuczna inteligencja')}</h1>
        <p className="setup-lead">{t('Aplikacja działa też bez AI. Nie będzie wtedy generatora planów, edytora AI ani automatycznych podsumowań.')}</p>
        <ModuleSwitches only={['ai']} />
        {on('ai') && <AiProvidersSettings />}
      </>}
      {step === 2 && <>
        <h1>{t('Poczta')}</h1>
        <p className="setup-lead">{t('Bez poczty linki do kont przekazujesz samodzielnie.')}</p>
        <ModuleSwitches only={['mail']} />
        {on('mail') && <SmtpSettings />}
      </>}
      {step === 3 && <>
        <h1>{t('Kopie zapasowe')}</h1>
        {settings && <BackupFields settings={settings} />}
      </>}
      <footer className="setup-foot">
        {onBack && <button type="button" className="btn-secondary" onClick={onBack}>{t('Wstecz')}</button>}
        <button type="button" className="btn-primary" disabled={busy} onClick={onNext}>{last ? t('Zakończ') : t('Dalej')}</button>
      </footer>
    </div>
  )
}
