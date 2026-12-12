/**
 * Drives the real interface for „Obejrzyj prezentację”: moves a cursor, types,
 * clicks and navigates while the API answers from fixtures (adapter.ts).
 * Chapters can be jumped to; pause and speed apply to every wait.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { t } from '../../i18n'
import { leaveTour } from './boot'
import { overrides, recorded } from './adapter'
import { MailScene, PhoneScene, type SceneName } from './scenes'

class Stopped extends Error {}

interface Ctx {
  go: (path: string) => Promise<void>
  say: (text: string) => void
  wait: (ms: number) => Promise<void>
  find: (selector: string, text?: string) => Promise<HTMLElement | null>
  click: (el: HTMLElement | null) => Promise<void>
  type: (el: HTMLElement | null, text: string, enter?: boolean) => Promise<void>
  scroll: (by: number | 'top') => Promise<void>
  scene: (name: SceneName, ms: number) => Promise<void>
  refresh: (key: readonly unknown[]) => void
}

interface Chapter { title: string; run: (c: Ctx) => Promise<void> }

interface TravelFixture { name: string; description?: string; startDate: string; endDate: string }
interface PlanFixture { view: { modules: { days?: unknown[] } } & Record<string, unknown> }

const CHAPTERS: Chapter[] = [
  {
    title: t('Pulpit i nowa podróż'),
    run: async c => {
      await c.go('/dashboard')
      c.say(t('Pulpit zbiera całą historię podróży: kraje, kontynenty, najbliższe wyjazdy i liczby.'))
      await c.wait(3200)
      await c.scroll(520)
      await c.wait(2600)
      await c.scroll('top')
      await c.go('/travel/new')
      c.say(t('Nowa podróż zaczyna się od nazwy i dat.'))
      const trip = await recorded<TravelFixture>('/api/travels/tour-lisbon')
      await c.type(await c.find(`input[placeholder="${t('np. Wakacje w Norwegii 2024')}"]`), trip?.name ?? 'Lisboa')
      await c.type(await c.find(`textarea[placeholder="${t('Krótki opis podróży...')}"]`), trip?.description ?? '')
      const dates = document.querySelectorAll<HTMLInputElement>('.editor-form input[type="date"]')
      if (trip) { await c.type(dates[0] ?? null, trip.startDate); await c.type(dates[1] ?? null, trip.endDate) }
      await c.type(await c.find(`input[placeholder="${t('np. Norwegia, Szwecja...')}"]`), t('Portugalia'), true)
      c.say(t('Rezerwacji nie trzeba przepisywać. Wystarczy je przesłać.'))
      await c.click(await c.find('.editor-form button[type="submit"]'))
      await c.wait(1800)
    },
  },
  {
    title: t('Mail z rezerwacją'),
    run: async c => {
      c.say(t('Potwierdzenie rezerwacji przesyłasz na adres swojej instalacji. Tag w adresie mówi, do której podróży należy.'))
      await c.scene('mail', 9000)
    },
  },
  {
    title: t('AI i pula zmian'),
    run: async c => {
      await c.go('/assistant?panel=inbox')
      c.say(t('AI czyta mail i załączniki. Zmiany czekają w puli, nic nie trafia do podróży bez Twojej zgody.'))
      await c.wait(3200)
      await c.scroll(420)
      await c.wait(2400)
      await c.scroll('top')
      await c.click(await c.find('button.btn-primary', t('Zatwierdź wybrane ({n})', { n: '' }).replace(/\s*\(\)\s*$/, '')))
      c.say(t('Zatwierdzone zmiany od razu są w podróży. Każdą operację można cofnąć.'))
      await c.wait(3000)
    },
  },
  {
    title: t('Plan dzień po dniu'),
    run: async c => {
      const plan = await recorded<PlanFixture>('/api/travels/tour-lisbon/plan-view')
      const days = plan?.view.modules.days ?? []
      const partial = (n: number) => plan && ({ ...plan, view: { ...plan.view, modules: { ...plan.view.modules, days: days.slice(0, n) } } })
      overrides.set('/api/travels/tour-lisbon/plan-view', partial(0))
      await c.go('/travel/tour-lisbon/plan')
      c.say(t('AI układa plan dzień po dniu z rezerwacji, notatek i Twojego stylu podróżowania.'))
      for (let n = 1; n <= days.length; n++) {
        await c.wait(1300)
        overrides.set('/api/travels/tour-lisbon/plan-view', partial(n))
        c.refresh(['travels', 'tour-lisbon', 'plan-view'])
      }
      overrides.delete('/api/travels/tour-lisbon/plan-view')
      await c.wait(2200)
      await c.scroll(560)
      c.say(t('Obok dni: mapa, rezerwacje do zrobienia, budżet i wskazówki.'))
      await c.wait(3600)
    },
  },
  {
    title: t('Telefon'),
    run: async c => {
      c.say(t('Aplikację na Androida parujesz kodem QR. Telefon przypomni o odprawie, płatności i końcu darmowego anulowania.'))
      await c.scene('phone', 10000)
      await c.go('/reminders')
      c.say(t('Te same przypomnienia są na stronie. Przychodzą mailem albo na telefon.'))
      await c.wait(3800)
    },
  },
  {
    title: t('Po podróży'),
    run: async c => {
      await c.go('/assistant/recordings/tour-rec')
      c.say(t('Rejestrator w telefonie zapisuje cały dzień. Z punktów GPS powstają przejazdy, wizyty i postoje.'))
      await c.wait(3600)
      await c.scroll(480)
      await c.wait(2600)
      await c.go('/travel/tour-sicily/photos')
      c.say(t('Zdjęcia same trafiają na właściwe dni według czasu i położenia.'))
      await c.wait(2000)
      await c.scroll(300)
      await c.wait(2600)
      await c.go('/travel/tour-sicily/map')
      c.say(t('Mapa podróży: trasy, noclegi, miejsca i zdjęcia.'))
      await c.wait(1200)
      await c.scroll(340)
      await c.wait(3600)
      await c.go('/travel/tour-sicily/expenses')
      c.say(t('Wydatki w walucie głównej, przeliczone kursem z dnia płatności.'))
      await c.wait(3600)
      await c.go('/travel/tour-sicily/summary')
      c.say(t('Podsumowanie zbiera fakty: koszty, odległości, noce w miastach.'))
      await c.wait(2600)
      await c.scroll(620)
      await c.wait(3200)
    },
  },
]

const SPEEDS = [1, 1.5, 2]

export default function TourDirector() {
  const navigateNow = useNavigate()
  // useNavigate gives a new function after every route change; the run must not restart.
  const nav = useRef(navigateNow)
  nav.current = navigateNow
  const qc = useQueryClient()
  const [chapter, setChapter] = useState(0)
  const [caption, setCaption] = useState('')
  const [paused, setPaused] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [scene, setScene] = useState<SceneName | null>(null)
  const [done, setDone] = useState(false)
  const [cursor, setCursor] = useState<{ x: number; y: number; down: boolean } | null>(null)
  const run = useRef(0)
  const live = useRef({ paused, speed })
  live.current = { paused, speed }

  const start = useCallback((from: number) => {
    const id = ++run.current
    setDone(false)
    setPaused(false)
    setScene(null)
    const alive = () => { if (run.current !== id) throw new Stopped() }
    /** Pause holds every wait; speed shortens it unless `fixed` (the CSS-timed scenes). */
    const wait = async (ms: number, fixed = false) => {
      let left = ms
      while (left > 0) {
        alive()
        const step = Math.min(50, left / (fixed ? 1 : live.current.speed))
        await new Promise(r => setTimeout(r, step))
        if (!live.current.paused) left -= step * (fixed ? 1 : live.current.speed)
      }
      alive()
    }
    const scroller = (el?: Element | null) => (el?.closest('.main-content') ?? document.querySelector('.main-content') ?? document.scrollingElement) as HTMLElement
    const point = async (el: HTMLElement) => {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      await wait(450)
      const r = el.getBoundingClientRect()
      setCursor(c => ({ x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2, down: c?.down ?? false }))
      await wait(650)
    }
    const ctx: Ctx = {
      go: async path => { alive(); nav.current(path); scroller().scrollTo({ top: 0 }); await wait(1100) },
      say: text => { alive(); setCaption(text) },
      wait,
      find: async (selector, text) => {
        for (let i = 0; i < 60; i++) {
          alive()
          const list = [...document.querySelectorAll<HTMLElement>(selector)]
          const hit = text ? list.find(el => el.textContent?.trim().startsWith(text)) : list[0]
          if (hit) return hit
          await new Promise(r => setTimeout(r, 100))
        }
        return null
      },
      click: async el => {
        if (!el) return
        await point(el)
        setCursor(c => c && { ...c, down: true })
        await wait(180)
        el.click()
        setCursor(c => c && { ...c, down: false })
        await wait(400)
      },
      type: async (el, text, enter) => {
        if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return
        await point(el)
        el.focus()
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
        const set = Object.getOwnPropertyDescriptor(proto, 'value')?.set
        const put = (v: string) => { set?.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
        if (el.type === 'date') { put(text); await wait(500); return }
        for (let i = 1; i <= text.length; i++) { put(text.slice(0, i)); await wait(text.length > 40 ? 18 : 55) }
        if (enter) el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
        await wait(300)
      },
      scroll: async by => {
        const box = scroller()
        box.scrollTo({ top: by === 'top' ? 0 : box.scrollTop + by, behavior: 'smooth' })
        await wait(700)
      },
      scene: async (name, ms) => { setScene(name); await wait(ms, true); setScene(null) },
      refresh: key => { qc.invalidateQueries({ queryKey: key }) },
    }
    ;(async () => {
      try {
        for (let i = from; i < CHAPTERS.length; i++) {
          alive()
          setChapter(i)
          await CHAPTERS[i].run(ctx)
        }
        setCursor(null)
        setCaption('')
        setDone(true)
      } catch (e) {
        if (!(e instanceof Stopped)) throw e
      }
    })()
  }, [qc])

  useEffect(() => {
    start(0)
    return () => { run.current++ }
  }, [start])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') leaveTour()
      if (e.key === ' ' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); setPaused(p => !p) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className={`tour${paused ? ' is-paused' : ''}`} aria-live="polite">
      <div className="tour-shield" />
      {cursor && <div className={`tour-cursor${cursor.down ? ' is-down' : ''}`} style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }} />}
      {scene === 'mail' && <MailScene />}
      {scene === 'phone' && <PhoneScene />}
      {done && (
        <div className="tour-end" role="dialog" aria-label={t('Koniec prezentacji')}>
          <div className="tour-end-card">
            <h2>{t('To była prezentacja OpenTravels')}</h2>
            <p>{t('Wszystko, co widać, działa na Twoim serwerze: podróże, maile z rezerwacjami, AI, telefon i zdjęcia. Dane w prezentacji są wymyślone.')}</p>
            <div className="tour-end-actions">
              <button type="button" className="btn-secondary" onClick={() => start(0)}>{t('Obejrzyj jeszcze raz')}</button>
              <button type="button" className="btn-primary" onClick={leaveTour}>{t('Zakończ prezentację')}</button>
            </div>
          </div>
        </div>
      )}
      <div className="tour-bar">
        <div className="tour-caption">{caption || ' '}</div>
        <div className="tour-controls">
          <ol className="tour-chapters">
            {CHAPTERS.map((ch, i) => (
              <li key={ch.title}>
                <button type="button" className={i === chapter ? 'is-on' : i < chapter ? 'is-past' : ''} onClick={() => start(i)} title={ch.title}>
                  <span className="tour-chapter-no">{i + 1}</span>
                  <span className="tour-chapter-name">{ch.title}</span>
                </button>
              </li>
            ))}
          </ol>
          <button type="button" className="tour-btn" onClick={() => setPaused(p => !p)} aria-label={paused ? t('Wznów') : t('Pauza')}>
            {paused ? t('Wznów') : t('Pauza')}
          </button>
          <button type="button" className="tour-btn" onClick={() => setSpeed(s => SPEEDS[(SPEEDS.indexOf(s) + 1) % SPEEDS.length])} title={t('Tempo')}>
            {speed}×
          </button>
          <button type="button" className="tour-btn tour-exit" onClick={leaveTour}>{t('Zakończ')}</button>
        </div>
      </div>
    </div>
  )
}
