export const TRANSPORT_CONFIG: Record<string, { label: string; color: string }> = {
  flight: { label: 'Lot', color: '#e53e3e' },
  train: { label: 'Pociąg', color: '#3182ce' },
  bus: { label: 'Autobus', color: '#38a169' },
  car: { label: 'Samochód', color: '#dd6b20' },
  taxi: { label: 'Taksówka', color: '#fb923c' },
  ferry: { label: 'Prom', color: '#00b5d8' },
  'tuk-tuk': { label: 'Tuk-tuk', color: '#9f7aea' },
  scooter: { label: 'Skuter', color: '#ed64a6' },
  bicycle: { label: 'Rower', color: '#48bb78' },
  walk: { label: 'Pieszo', color: '#718096' },
  cable_car: { label: 'Kolejka', color: '#805ad5' },
  metro: { label: 'Metro', color: '#2b6cb0' },
  none: { label: '-', color: '#a0aec0' },
}

export const SOUVENIR_TYPES: Record<string, string> = {
  Wiza: 'Wiza',
  wiza: 'Wiza',
  magnesy: 'Magnesy',
  pocztówki: 'Pocztówki',
  figurki: 'Figurki',
  tkaniny: 'Tkaniny',
  jedzenie: 'Jedzenie',
  akcesoria: 'Akcesoria',
  pluszak: 'Pluszak',
  sztuka: 'Sztuka',
}

export const EXPENSE_CATEGORIES: Record<string, { label: string; color: string }> = {
  transport: { label: 'Transport', color: '#e53e3e' },
  zakwaterowanie: { label: 'Zakwaterowanie', color: '#3182ce' },
  jedzenie: { label: 'Jedzenie', color: '#38a169' },
  atrakcje: { label: 'Atrakcje', color: '#d69e2e' },
  zakupy: { label: 'Zakupy', color: '#9f7aea' },
  pamiątki: { label: 'Zakupy', color: '#9f7aea' },
  inne: { label: 'Inne', color: '#718096' },
}

export const ATTRACTION_SUBCATEGORY_LABELS: Record<string, string> = {
  muzeum: 'Muzeum',
  zabytek: 'Zabytek',
  zoo: 'Zoo',
  natura: 'Natura',
  park: 'Park',
  kościół: 'Kościół',
  świątynia: 'Świątynia',
  'punkt widokowy': 'Punkt widokowy',
  plaża: 'Plaża',
  rynek: 'Rynek',
  'centrum handlowe': 'Centrum handlowe',
  restauracja: 'Restauracja',
  dostawa: 'Dostawa',
  kawiarnia: 'Kawiarnia',
  'street food': 'Street Food',
  'fast food': 'Fast Food',
  bar: 'Bar',
}
