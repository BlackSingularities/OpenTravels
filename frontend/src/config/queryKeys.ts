export const queryKeys = {
  /** Differs for a guest and a signed-in user, hence the token. */
  instance: (token: string | null) => ['instance', token] as const,
  instanceSettings: () => ['admin', 'instance'] as const,
  devices: () => ['devices'] as const,
  mailbox: () => ['mailbox'] as const,
  changes: {
    list: () => ['changes', 'list'] as const,
    count: () => ['changes', 'count'] as const,
  },
  modules: () => ['modules'] as const,
  update: () => ['update'] as const,
  travels: {
    all: (filters?: object) => ['travels', filters] as const,
    meta: () => ['travels', 'meta'] as const,
    detail: (id: string) => ['travels', id] as const,
    timeline: (id: string) => ['travels', id, 'timeline'] as const,
    photos: (id: string) => ['travels', id, 'photos'] as const,
    expenses: (id: string) => ['travels', id, 'expenses'] as const,
    transport: (id: string) => ['travels', id, 'transport'] as const,
    expenseItems: (id: string) => ['travels', id, 'expense-items'] as const,
    accommodations: (id: string) => ['travels', id, 'accommodations'] as const,
    summaryMetrics: (id: string) => ['travels', id, 'summary-metrics'] as const,
    planView: (id: string) => ['travels', id, 'plan-view'] as const,
  },
  photos: {
    all: (filters?: object) => ['photos', filters] as const,
    meta: () => ['photos', 'meta'] as const,
    detail: (id: string) => ['photos', id] as const,
    exif: (id: string) => ['photos', id, 'exif'] as const,
    locationHints: (ids: string[]) => ['photos', 'location-hints', ids] as const,
  },
  transport: {
    flights: (filters?: object) => ['transport', 'flights', filters] as const,
    carTrips: (filters?: object) => ['transport', 'car-trips', filters] as const,
    other: (filters?: object) => ['transport', 'other', filters] as const,
    all: (filters?: object) => ['transport', 'all', filters] as const,
  },
  expenseItems: {
    all: (filters?: object) => ['expense-items', filters] as const,
    meta: () => ['expense-items', 'meta'] as const,
    detail: (id: string) => ['expense-items', id] as const,
  },
  expenses: {
    all: (filters?: object) => ['expenses', filters] as const,
    summary: () => ['expenses', 'summary'] as const,
  },
  accommodations: {
    all: (filters?: object) => ['accommodations', filters] as const,
  },
  statistics: {
    general: () => ['statistics'] as const,
    airports: () => ['statistics', 'airports'] as const,
    transport: () => ['statistics', 'transport'] as const,
  },
  map: {
    world: (filters?: object) => ['map', 'world', filters] as const,
    travel: (id: string) => ['map', 'travel', id] as const,
  },
  planner: {
    style: () => ['planner', 'style'] as const,
    plans: () => ['planner', 'plans'] as const,
    plan: (id: string) => ['planner', 'plans', id] as const,
  },
  recorder: {
    all: () => ['recorder'] as const,
    list: () => ['recorder', 'list'] as const,
    recording: (id: string) => ['recorder', 'recording', id] as const,
    track: (id: string) => ['recorder', 'track', id] as const,
  },
  reminders: {
    list: () => ['reminders'] as const,
    settings: () => ['reminder-settings'] as const,
  },
  documents: () => ['documents'] as const,
  exchangeRates: () => ['exchange-rates'] as const,
  weather: {
    travel: (id: string) => ['weather', 'travel', id] as const,
  },
}
