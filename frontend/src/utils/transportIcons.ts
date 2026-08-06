import { Bike, Bus, Car, Footprints, Plane, Route, Ship, Train, type LucideIcon } from 'lucide-react'

const TRANSPORT_ICONS: Record<string, LucideIcon> = {
  flight: Plane,
  car: Car,
  train: Train,
  pociąg: Train,
  metro: Train,
  tram: Train,
  cable_car: Train,
  bus: Bus,
  autobus: Bus,
  ferry: Ship,
  prom: Ship,
  taxi: Car,
  taksówka: Car,
  samochód: Car,
  scooter: Bike,
  'tuk-tuk': Car,
  walk: Footprints,
  bicycle: Bike,
  mixed: Route,
  other: Route,
}

export function getTransportIcon(type?: string): LucideIcon {
  return TRANSPORT_ICONS[(type ?? '').toLowerCase()] ?? Route
}
