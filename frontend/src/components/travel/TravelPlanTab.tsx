import PlanDocument from '../../features/plan/PlanDocument'

/** Travel plan: a block document. Read-only in the travel view, edited in the travel editor. */
export default function TravelPlanTab({ travelId, editable = false }: { travelId: string; editable?: boolean }) {
  return <PlanDocument key={travelId} travelId={travelId} editable={editable} />
}
