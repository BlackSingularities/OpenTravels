import { create } from 'zustand'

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
