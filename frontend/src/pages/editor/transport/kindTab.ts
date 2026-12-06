import type { Ref } from 'react'

/** Imperative handle of a transport kind's editor (form modal + actions); the list lives in StepTransport. */
export interface KindHandle<T> {
  add: (type?: string) => void
  edit: (item: T) => void
  duplicate: (item: T) => Promise<void>
  remove: (id: string) => Promise<void>
}

export interface KindTabProps<T> {
  travelId: string
  ref?: Ref<KindHandle<T>>
  onToast?: (text: string, tone?: 'ok' | 'bad') => void
}
