import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle, ExternalLink, RefreshCw, Search } from '../../components/icons/symbols'
import { adminApi } from '../../api/auth'
import AdminPanel, { AdminLoading } from './AdminPanel'
import { t } from '../../i18n'

interface ProviderRow {
  id: string
  label: string
  kind: 'openai' | 'anthropic'
  keyConfigured: boolean
  keyOptional: boolean
  customBase: boolean
  baseUrl: string
  defaultBase: string
  docs?: string | null
  hint?: string | null
  ready: boolean
  files: boolean
  web: boolean
}

interface AiConfig {
  ai_main_provider: string
  ai_openrouter_model: string
  ai_openrouter_temperature: number
  ai_recorder_provider: string
  ai_recorder_model: string
  ai_recorder_temperature: number
  ai_web_search: boolean
  ai_web_search_max: number
  providers: ProviderRow[]
}

type Slot = 'main' | 'recorder'
type ModelRow = { id: string; name?: string; inputModalities?: string[] }

/**
 * Dostawcy AI i przypisanie modeli do funkcji. Każdy dostawca ma własny klucz
 * (szyfrowany na serwerze); funkcja wybiera „dostawca + model”. Rejestrator może
 * mieć osobny slot — pusty model oznacza model główny.
 */
export default function AiProvidersSettings() {
  const qc = useQueryClient()
  const { data: ai, isLoading } = useQuery<AiConfig>({ queryKey: ['admin', 'ai'], queryFn: adminApi.getAi })
  const [keys, setKeys] = useState<Record<string, string>>({})
  const [bases, setBases] = useState<Record<string, string>>({})
  const [clear, setClear] = useState<Record<string, boolean>>({})
  const [slots, setSlots] = useState<Record<Slot, { provider: string; model: string; temperature: string }> | null>(null)
  const [web, setWeb] = useState({ on: false, max: '3' })
  const [pickFor, setPickFor] = useState<Slot>('main')
  const [modelQuery, setModelQuery] = useState('')
  const [showAll, setShowAll] = useState(false)

  if (ai && !slots) {
    setWeb({ on: ai.ai_web_search, max: String(ai.ai_web_search_max) })
    setSlots({
      main: { provider: ai.ai_main_provider || 'openrouter', model: ai.ai_openrouter_model || '', temperature: String(ai.ai_openrouter_temperature ?? 0.2) },
      recorder: { provider: ai.ai_recorder_provider || '', model: ai.ai_recorder_model || '', temperature: String(ai.ai_recorder_temperature ?? 0.1) },
    })
  }

  const providers = ai?.providers ?? []
  const byId = useMemo(() => Object.fromEntries(providers.map(p => [p.id, p])), [providers])
  const slotProvider = (slot: Slot) => (slots ? (slots[slot].provider || slots.main.provider) : 'openrouter')
  // Model list is fetched on demand, for the provider of the slot whose button was pressed.
  const [modelsFor, setModelsFor] = useState<string | null>(null)
  const pickProvider = modelsFor ?? slotProvider(pickFor)
  const models = useQuery<ModelRow[]>({
    queryKey: ['admin', 'ai-models', modelsFor],
    queryFn: () => adminApi.aiProviderModels(modelsFor!),
    enabled: modelsFor !== null,
    retry: false,
    staleTime: 5 * 60_000,
  })

  const save = useMutation({
    mutationFn: () => {
      const providerPatch: Record<string, { apiKey?: string; baseUrl?: string; clearKey?: boolean }> = {}
      for (const p of providers) {
        const entry: { apiKey?: string; baseUrl?: string; clearKey?: boolean } = {}
        if (keys[p.id]?.trim()) entry.apiKey = keys[p.id].trim()
        if (bases[p.id] !== undefined) entry.baseUrl = bases[p.id]
        if (clear[p.id]) entry.clearKey = true
        if (Object.keys(entry).length) providerPatch[p.id] = entry
      }
      return adminApi.saveAi({
        ai_main_provider: slots!.main.provider,
        ai_openrouter_model: slots!.main.model.trim(),
        ai_openrouter_temperature: parseFloat(slots!.main.temperature) || 0.2,
        ai_recorder_provider: slots!.recorder.provider,
        ai_recorder_model: slots!.recorder.model.trim(),
        ai_recorder_temperature: parseFloat(slots!.recorder.temperature) || 0.1,
        ai_web_search: web.on,
        ai_web_search_max: Math.min(10, Math.max(1, Math.round(Number(web.max)) || 3)),
        providers: providerPatch,
      })
    },
    onSuccess: () => {
      setKeys({}); setClear({}); setBases({})
      void qc.invalidateQueries()
    },
  })

  const setSlot = (slot: Slot, patch: Partial<{ provider: string; model: string; temperature: string }>) =>
    setSlots(s => (s ? { ...s, [slot]: { ...s[slot], ...patch } } : s))

  const mainReady = slots ? !!byId[slots.main.provider]?.ready && !!slots.main.model : false
  const visibleProviders = providers.filter(p =>
    showAll || p.ready || p.id === slots?.main.provider || p.id === slots?.recorder.provider || keys[p.id] || bases[p.id])
  const list = models.data ?? []
  const q = modelQuery.trim().toLowerCase()
  const filtered = list.filter(m => !q || m.id.toLowerCase().includes(q) || (m.name ?? '').toLowerCase().includes(q))
  const modelError = (models.error as { response?: { data?: { detail?: string } } } | null)?.response?.data?.detail

  return (
    <AdminPanel
      title={t('Modele AI')}
      aside={ai && <span className={`adm-status adm-status--${mainReady ? 'green' : 'red'}`}>{mainReady ? `${byId[slots!.main.provider]?.label}` : 'nieskonfigurowane'}</span>}
    >
      {isLoading || !slots ? <AdminLoading /> : (
        <form className="adm-form" onSubmit={e => { e.preventDefault(); save.mutate() }}>
          <p className="adm-hint">
            {t('Dodaj klucze dostawców, z których chcesz korzystać, a potem przypisz model do każdej funkcji. Klucze są szyfrowane na serwerze i nigdy nie wracają do przeglądarki. Koszt w statystykach pochodzi od dostawcy; nie każdy go podaje.')}
          </p>

          <div className="adm-ai-providers" role="list">
            {visibleProviders.map(p => (
              <div key={p.id} className={`adm-ai-provider${p.ready ? ' is-ready' : ''}`} role="listitem">
                <div className="adm-ai-provider-head">
                  <b>{p.label}</b>
                  <span className={`adm-status adm-status--${p.ready ? 'green' : 'red'}`}>
                    {p.ready ? (p.keyConfigured ? t('klucz zapisany') : 'gotowy') : p.customBase && !p.baseUrl ? t('podaj adres') : t('brak klucza')}
                  </span>
                  {p.docs && <a href={p.docs} target="_blank" rel="noreferrer" className="adm-ai-docs">{t('Klucz')} <ExternalLink size={12} /></a>}
                </div>
                <div className="adm-form-grid">
                  <label className="field">
                    <span className="field-label">{t('Klucz API')}{p.keyOptional ? ` ${t('(opcjonalnie)')}` : ''}</span>
                    <input type="password" autoComplete="new-password" value={keys[p.id] ?? ''}
                      placeholder={p.keyConfigured ? t('zapisany, wpisz, by zmienić') : p.keyOptional ? t('niepotrzebny lokalnie') : t('wklej klucz')}
                      onChange={e => setKeys(k => ({ ...k, [p.id]: e.target.value }))} />
                  </label>
                  {p.customBase ? (
                    <label className="field">
                      <span className="field-label">{t('Adres endpointu')}</span>
                      <input type="url" value={bases[p.id] ?? p.baseUrl} placeholder={p.defaultBase || 'https://…/v1'}
                        onChange={e => setBases(b => ({ ...b, [p.id]: e.target.value }))} />
                    </label>
                  ) : (
                    <div className="adm-ai-meta">
                      <span>{p.kind === 'anthropic' ? 'API Messages (natywne)' : 'API zgodne z OpenAI'}</span>
                      <span>{p.files ? t('obrazy i PDF') : t('obrazy; PDF pomijane')}</span>
                      {p.web && <span>{t('wyszukiwanie w internecie')}</span>}
                    </div>
                  )}
                </div>
                {p.hint && <p className="adm-hint">{p.hint}</p>}
                {p.keyConfigured && (
                  <label className="adm-ai-clear">
                    <input type="checkbox" checked={!!clear[p.id]} onChange={e => setClear(c => ({ ...c, [p.id]: e.target.checked }))} /> {t('Usuń zapisany klucz')}
                  </label>
                )}
              </div>
            ))}
          </div>
          <button type="button" className="btn-secondary adm-ai-more" onClick={() => setShowAll(v => !v)}>
            {showAll ? t('Pokaż tylko skonfigurowanych') : t('Dodaj dostawcę ({providers} dostępnych)', { providers: providers.length })}
          </button>

          {(['main', 'recorder'] as Slot[]).map(slot => {
            const s = slots[slot]
            return (
              <fieldset key={slot} className="adm-ai-slot">
                <legend>{slot === 'main' ? t('Model główny') : 'Model rejestratora GPS'}</legend>
                <p className="adm-hint">
                  {slot === 'main'
                    ? t('Edytor AI, podsumowania podróży i generator planów. Edytor czyta zdjęcia i bilety — wybierz model z wejściem obrazów.')
                    : t('Poprawia rodzaje transportu, nazywa miejsca i zamienia notatki głosowe na wpisy. Wystarczy szybki, tani model z dobrym JSON-em. Pusty model = model główny.')}
                </p>
                <div className="adm-form-grid">
                  <label className="field">
                    <span className="field-label">{t('Dostawca')}</span>
                    <select value={s.provider} onChange={e => setSlot(slot, { provider: e.target.value })}>
                      {slot === 'recorder' && <option value="">{t('jak model główny')}</option>}
                      {providers.map(p => <option key={p.id} value={p.id}>{p.label}{p.ready ? '' : ` ${t('— nieskonfigurowany')}`}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">{t('Temperatura (0–2)')}</span>
                    <input type="number" min="0" max="2" step="0.1" value={s.temperature} onChange={e => setSlot(slot, { temperature: e.target.value })} />
                  </label>
                </div>
                <label className="field">
                  <span className="field-label">{t('Model')}</span>
                  <div className="adm-form-row adm-form-row--tight">
                    <input type="text" value={s.model}
                      placeholder={slot === 'recorder' ? (slots.main.model || t('jak model główny')) : t('np. google/gemini-2.5-flash, claude-sonnet-4-5, gpt-4.1-mini')}
                      onFocus={() => setPickFor(slot)} onChange={e => setSlot(slot, { model: e.target.value })} />
                    <button type="button" className="btn-secondary" disabled={models.isFetching}
                      onClick={() => {
                        setPickFor(slot)
                        const pid = slotProvider(slot)
                        if (pid === modelsFor) models.refetch(); else setModelsFor(pid)
                      }}>
                      <RefreshCw size={14} className={models.isFetching && pickFor === slot ? 'admin-spin' : undefined} /> {t('Lista modeli')}
                    </button>
                  </div>
                </label>
              </fieldset>
            )
          })}

          <fieldset className="adm-ai-slot">
            <legend>{t('Wyszukiwanie w internecie')}</legend>
            <p className="adm-hint">
              {t('Model szuka sam i tylko wtedy, gdy odpowiedź zależy od czegoś, czego nie ma w danych i co się zmienia, np. godzin otwarcia, cen albo rozkładów. Dotyczy Asystenta, planów i podsumowań. Maile są zawsze czytane bez internetu. Każde wyszukiwanie jest płatne u dostawcy, zwykle około 1 centa.')}
            </p>
            <div className="adm-form-grid">
              <label className="adm-ai-check">
                <input type="checkbox" checked={web.on} onChange={e => setWeb(w => ({ ...w, on: e.target.checked }))} /> {t('Pozwól modelowi szukać w internecie')}
              </label>
              <label className="field">
                <span className="field-label">{t('Najwięcej wyszukiwań na jedno zapytanie do modelu')}</span>
                <input type="number" min="1" max="10" step="1" value={web.max} disabled={!web.on} onChange={e => setWeb(w => ({ ...w, max: e.target.value }))} />
              </label>
            </div>
            {web.on && !byId[slots.main.provider]?.web && (
              <p className="adm-notice">{t('{provider} nie ma tu wyszukiwania. Działa z dostawcami: {list}.', { provider: byId[slots.main.provider]?.label ?? '', list: providers.filter(p => p.web).map(p => p.label).join(', ') })}</p>
            )}
          </fieldset>

          {modelError && <p className="adm-notice" role="alert">{modelError}</p>}
          {list.length > 0 && (
            <div className="adm-models">
              <label className="reg-search">
                <Search size={14} aria-hidden="true" />
                <input value={modelQuery} onChange={e => setModelQuery(e.target.value)}
                  placeholder={t('Filtruj {list} modeli {label} — wybór trafi do: {x}', { list: list.length, label: byId[pickProvider]?.label ?? '', x: pickFor === 'main' ? t('model główny') : 'rejestrator' })}
                  aria-label={t('Filtruj modele')} />
              </label>
              <div className="adm-model-list" role="listbox" aria-label={t('Modele')}>
                {filtered.slice(0, 200).map(m => (
                  <button key={m.id} type="button" role="option" aria-selected={slots[pickFor].model === m.id}
                    className="adm-model" onClick={() => setSlot(pickFor, { model: m.id, ...(pickFor === 'recorder' && !slots.recorder.provider ? { provider: pickProvider } : {}) })}>
                    <span className="adm-model-id">{m.id}</span>
                    <span className="adm-model-meta">{m.name || byId[pickProvider]?.label}{m.inputModalities?.length ? t(', wejście: {x}', { x: m.inputModalities.join(', ') }) : ''}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {save.isError && <p className="adm-notice" role="alert">{(save.error as { response?: { data?: { detail?: string } } })?.response?.data?.detail ?? t('Nie udało się zapisać')}</p>}
          {save.isSuccess && !save.isPending && <p className="adm-notice adm-notice--ok" role="status"><CheckCircle size={14} /> {t('Ustawienia AI zapisane.')}</p>}
          <div className="adm-form-actions">
            <button type="submit" className="btn-primary" disabled={save.isPending}>{save.isPending ? t('Zapisywanie…') : t('Zapisz ustawienia')}</button>
          </div>
        </form>
      )}
    </AdminPanel>
  )
}
