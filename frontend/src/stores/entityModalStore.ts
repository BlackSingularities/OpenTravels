import { create } from 'zustand'
import { withBase } from '../config/env'

/**
 * Every record type has exactly one detail modal. Any view that wants to show
 * a record's details calls `openEntity` — `EntityModalHost` (mounted once in
 * AppLayout) picks the right modal, so a flight, a stay or a purchase looks the
 * same whether it was clicked on the journey, in Wydatki or in its own registry.
 */
export type EntityKind = 'transport' | 'accommodation' | 'activity' | 'purchase' | 'country'

export interface OpenEntity {
  kind: EntityKind
  record: any
  travelId?: string
  travelName?: string
  /** Registry pages that allow deleting from the modal pass this. */
  onDelete?: (record: any) => void
}

interface EntityModalStore {
  entity: OpenEntity | null
  openEntity: (entity: OpenEntity) => void
  closeEntity: () => void
}

export const useEntityModal = create<EntityModalStore>(set => ({
  entity: null,
  openEntity: entity => set({ entity }),
  closeEntity: () => set({ entity: null }),
}))

// ── opening a record in a new browser tab ────────────────────────────────────
// The record is already in hand, so it is handed over through localStorage
// under a one-time key (`?entity=<key>` in the new tab's address), and
// EntityModalHost opens it there once the page is up.
const HANDOFF = 'entity-handoff:'
const HANDOFF_TTL_MS = 5 * 60 * 1000

export function openEntityInNewTab(entity: OpenEntity, path: string) {
  const key = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
  try {
    // drop handoffs that were never picked up (a blocked pop-up)
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (!k?.startsWith(HANDOFF)) continue
      const at = Number(JSON.parse(localStorage.getItem(k) || '{}').at)
      if (!(Date.now() - at < HANDOFF_TTL_MS)) localStorage.removeItem(k)
    }
    const { onDelete: _drop, ...plain } = entity
    localStorage.setItem(HANDOFF + key, JSON.stringify({ ...plain, at: Date.now() }))
  } catch {
    return false
  }
  const sep = path.includes('?') ? '&' : '?'
  window.open(withBase(`${path}${sep}entity=${key}`), '_blank', 'noopener')
  return true
}

/** The record a tab was opened for (`?entity=<key>`), taken once. */
export function takeHandedOverEntity(key: string): OpenEntity | null {
  try {
    const raw = localStorage.getItem(HANDOFF + key)
    if (!raw) return null
    localStorage.removeItem(HANDOFF + key)
    const { at, ...entity } = JSON.parse(raw)
    return Date.now() - Number(at) < HANDOFF_TTL_MS ? entity as OpenEntity : null
  } catch {
    return null
  }
}

/** Expense rows (`/api/expenses`) carry their source record — open that record's modal. */
export function entityFromExpense(expense: any): OpenEntity | null {
  const record = expense?.sourceRecord
  if (!record) return null
  switch (expense._source) {
    case 'accommodation': return { kind: 'accommodation', record }
    case 'flight': return { kind: 'transport', record: { ...record, type: 'flight' } }
    case 'car': return { kind: 'transport', record: { ...record, type: 'car' } }
    case 'transport': return { kind: 'transport', record }
    case 'activity': return { kind: 'activity', record: { ...record, kind: 'activity' } }
    case 'purchase': return { kind: 'purchase', record: { ...record, kind: 'purchase' } }
    default: return null
  }
}
