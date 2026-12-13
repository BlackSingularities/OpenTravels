import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { AssistantThreadSummary } from '../../api/assistant'
import { Search, Pencil, Trash2 } from '../../components/icons/symbols'
import { confirm } from '../../components/ui/confirm'
import { t } from '../../i18n'
import type { TravelSummary } from '../../types'

const DAY = 86_400_000
const GROUPS = [t('Dziś'), t('Wczoraj'), t('Ostatnie 7 dni'), t('Ostatnie 30 dni'), t('Starsze')]

/** Index into GROUPS, counted in whole local days. */
function groupOf(at: string, today: number) {
  const day = new Date(at).setHours(0, 0, 0, 0)
  const ago = Math.round((today - day) / DAY)
  return ago <= 0 ? 0 : ago === 1 ? 1 : ago <= 7 ? 2 : ago <= 30 ? 3 : 4
}

/** Conversations by date, newest first, with a search once the list gets long. */
export default function Threads({ threads, travels, activeId, newHref, onOpen, onRemove }: {
  threads: AssistantThreadSummary[]
  travels: TravelSummary[]
  activeId?: string
  /** Omitted when the top bar carries the "Nowa rozmowa" button. */
  newHref?: string
  /** A conversation (or a new one) was picked — narrow screens close the list. */
  onOpen: () => void
  onRemove: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const travelName = (id: string | null) => travels.find(x => x.id === id)?.name ?? ''
  const needle = query.trim().toLowerCase()
  const shown = threads.filter(x => !needle || `${x.title} ${travelName(x.travelId)}`.toLowerCase().includes(needle))
  const today = new Date().setHours(0, 0, 0, 0)

  const remove = async (id: string) => {
    const ok = await confirm(t('Rozmowa zniknie. Propozycje w skrzynce i zapisane dane zostają.'), {
      title: t('Usunąć rozmowę?'), confirmLabel: t('Usuń'), cancelLabel: t('Anuluj'),
    })
    if (ok) onRemove(id)
  }

  return (
    <>
      {newHref && <Link to={newHref} className="as-new" onClick={onOpen}><Pencil size={17} />{t('Nowa rozmowa')}</Link>}
      {threads.length > 8 && (
        <label className="as-search">
          <Search size={15} />
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={t('Szukaj w rozmowach')} aria-label={t('Szukaj w rozmowach')} />
        </label>
      )}
      {shown.length === 0 && <p className="as-muted">{needle ? t('Brak wyników') : t('Jeszcze nie rozmawialiście.')}</p>}
      {GROUPS.map((label, i) => {
        const own = shown.filter(x => groupOf(x.updatedAt, today) === i)
        if (!own.length) return null
        return (
          <section key={label} className="as-side-block">
            <h3>{label}</h3>
            <ul className="as-threads">
              {own.map(x => (
                <li key={x.id} className={x.id === activeId ? 'is-active' : undefined}>
                  <Link to={`/assistant/${x.id}`} className="as-thread" onClick={onOpen} aria-current={x.id === activeId ? 'page' : undefined}
                    title={[x.title, travelName(x.travelId)].filter(Boolean).join(' · ')}>
                    <span className="as-thread-title">{x.title || t('Nowa rozmowa')}</span>
                    {x.busy && <i className="as-dot" title={t('Asystent pisze odpowiedź')} />}
                  </Link>
                  <button type="button" className="icon-btn as-thread-del" title={t('Usuń rozmowę')} aria-label={t('Usuń rozmowę')} onClick={() => remove(x.id)}><Trash2 size={14} /></button>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </>
  )
}
