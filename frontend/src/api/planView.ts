import client from './client'
import type { PlanViewDoc, PlanViewResponse } from '../features/plan-view/types'

/** Plan visualisation: read with facts, save, regenerate per module, move items into real data. */
export const planViewApi = {
  get: (travelId: string): Promise<PlanViewResponse> => client.get(`/travels/${travelId}/plan-view`).then(r => r.data),
  save: (travelId: string, view: PlanViewDoc): Promise<PlanViewDoc> =>
    client.put(`/editor/travels/${travelId}/plan-view`, view).then(r => r.data),
  /** scope: all | frame | day:RRRR-MM-DD — saves the result and keeps the previous version for undo. */
  generate: (travelId: string, scope: string): Promise<PlanViewDoc> =>
    client.post(`/editor/travels/${travelId}/plan-view/generate`, { scope }, { timeout: 420000 }).then(r => r.data),
  undo: (travelId: string): Promise<PlanViewDoc> => client.post(`/editor/travels/${travelId}/plan-view/undo`).then(r => r.data),
  draft: (travelId: string, itemId: string): Promise<{ kind: 'otherTransport' | 'activity' | null; record: Record<string, unknown> }> =>
    client.post(`/editor/travels/${travelId}/plan-view/items/${itemId}/execute`, { dryRun: true }).then(r => r.data),
  execute: (travelId: string, itemId: string, record?: Record<string, unknown>): Promise<{ view: PlanViewDoc }> =>
    client.post(`/editor/travels/${travelId}/plan-view/items/${itemId}/execute`, record ? { record } : {}).then(r => r.data),
  setStatus: (travelId: string, itemId: string, status: 'planned' | 'done' | 'skipped'): Promise<PlanViewDoc> =>
    client.post(`/editor/travels/${travelId}/plan-view/items/${itemId}/status`, { status }).then(r => r.data),
}
