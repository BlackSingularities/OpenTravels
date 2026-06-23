export const queryKeys = {
  auth: {
    status: () => ['auth', 'status'] as const,
    me: () => ['auth', 'me'] as const,
  },
  travels: {
    all: (filters?: object) => ['travels', filters] as const,
    meta: () => ['travels', 'meta'] as const,
    detail: (id: string) => ['travels', id] as const,
    timeline: (id: string) => ['travels', id, 'timeline'] as const,
    photos: (id: string) => ['travels', id, 'photos'] as const,
    expenses: (id: string) => ['travels', id, 'expenses'] as const,
    transport: (id: string) => ['travels', id, 'transport'] as const,
    souvenirs: (id: string) => ['travels', id, 'souvenirs'] as const,
    accommodations: (id: string) => ['travels', id, 'accommodations'] as const,
  },
  photos: {
    all: (filters?: object) => ['photos', filters] as const,
    meta: () => ['photos', 'meta'] as const,
    detail: (id: string) => ['photos', id] as const,
  },
  transport: {
    flights: (filters?: object) => ['transport', 'flights', filters] as const,
    carTrips: (filters?: object) => ['transport', 'car-trips', filters] as const,
    other: (filters?: object) => ['transport', 'other', filters] as const,
    all: (filters?: object) => ['transport', 'all', filters] as const,
  },
  souvenirs: {
    all: (filters?: object) => ['souvenirs', filters] as const,
    meta: () => ['souvenirs', 'meta'] as const,
    detail: (id: string) => ['souvenirs', id] as const,
  },
  expenses: {
    all: (filters?: object) => ['expenses', filters] as const,
    summary: () => ['expenses', 'summary'] as const,
  },
  accommodations: {
    all: (filters?: object) => ['accommodations', filters] as const,
  },
  places: {
    all: (filters?: object) => ['places', filters] as const,
    meta: () => ['places', 'meta'] as const,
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
  exchangeRates: () => ['exchange-rates'] as const,
  weather: {
    travel: (id: string) => ['weather', 'travel', id] as const,
  },
}
