import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, Pencil } from 'lucide-react'
import PlanDocument from '../../features/plan/PlanDocument'
import PlanView from '../../features/plan-view/PlanView'
import { useAuthStore } from '../../stores/authStore'

type Page = 'plan' | 'scratch'

/**
 * Travel plan, in two pages:
 * - „Brudnopis” — the block document where everything goes in (text, pasted tables, images, clippings).
 *   It lives only in the travel editor.
 * - „Plan” — the visualisation AI builds from the scratchpad and the trip's real records.
 *   Read in the travel view (with ticking items off into real data), generated in the editor.
 */
export default function TravelPlanTab({ travelId, editable = false }: { travelId: string; editable?: boolean }) {
  const { isDemo } = useAuthStore()
  const key = `travel-plan-page:${travelId}`
  const [page, setPage] = useState<Page>(() => (sessionStorage.getItem(key) as Page) || 'plan')
  const go = (p: Page) => { setPage(p); try { sessionStorage.setItem(key, p) } catch { /* ignore */ } }

  if (!editable) return <>
    <PlanView key={travelId} travelId={travelId} />
    {!isDemo && <p className="tpv-edit-link"><Link to={`/travel/${travelId}/edit?tab=plan`}><Pencil size={14} />Brudnopis i generowanie planu</Link></p>}
  </>

  return <div className="tpv-workspace">
    <div className="segmented tpv-pages" role="tablist" aria-label="Plan podróży">
      <button type="button" role="tab" aria-selected={page === 'plan'} className={page === 'plan' ? 'is-active' : ''} onClick={() => go('plan')}><CalendarDays size={15} />Plan</button>
      <button type="button" role="tab" aria-selected={page === 'scratch'} className={page === 'scratch' ? 'is-active' : ''} onClick={() => go('scratch')}><Pencil size={15} />Brudnopis</button>
    </div>
    {page === 'scratch'
      ? <>
        <p className="tpv-scratch-hint">Wrzucaj tu wszystko: notatki, wklejone rozkłady i tabele, zrzuty map, bilety, linki. Na stronie „Plan” AI ułoży z tego — oraz z lotów, noclegów i składu ekipy — plan dzień po dniu.</p>
        <PlanDocument key={travelId} travelId={travelId} editable />
      </>
      : <PlanView key={travelId} travelId={travelId} editable />}
  </div>
}
