import client from './client'
import type {
  PlanConvertSelection, PlanRequest, PlanSection, PlanSummaryRow, StyleProfile, TravelPlan,
} from '../types/planner'

export const plannerApi = {
  style: (): Promise<StyleProfile> => client.get('/planner/style').then(r => r.data),
  list: (): Promise<PlanSummaryRow[]> => client.get('/planner/plans').then(r => r.data),
  get: (id: string): Promise<TravelPlan> => client.get(`/planner/plans/${id}`).then(r => r.data),
  generate: (request: PlanRequest): Promise<TravelPlan> =>
    client.post('/planner/generate', request).then(r => r.data),
  update: (id: string, patch: Partial<TravelPlan>) =>
    client.put(`/planner/plans/${id}`, patch).then(r => r.data),
  remove: (id: string) => client.delete(`/planner/plans/${id}`).then(r => r.data),
  regenerate: (id: string, section: PlanSection, instruction?: string): Promise<TravelPlan> =>
    client.post(`/planner/plans/${id}/regenerate`, { section, instruction }).then(r => r.data),
  convert: (id: string, selection: PlanConvertSelection): Promise<{ ok: boolean; travelId: string; created: Array<{ kind: string; id: string; name?: string }> }> =>
    client.post(`/planner/plans/${id}/convert`, selection).then(r => r.data),
}
