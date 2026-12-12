import { createElement, forwardRef, type ForwardRefExoticComponent, type RefAttributes, type SVGProps } from 'react'
import AppIcon, { type AppIconName } from '../components/icons/AppIcon'
import { normalizeTransportType } from '../config/constants'

type TransportIcon = ForwardRefExoticComponent<
  Omit<SVGProps<SVGSVGElement>, 'name'> & { size?: number | string } & RefAttributes<SVGSVGElement>
>

const makeTransportIcon = (name: AppIconName): TransportIcon => forwardRef<SVGSVGElement, Omit<SVGProps<SVGSVGElement>, 'name'> & { size?: number | string }>(
  function TransportIconComponent({ size = 20, ...props }, ref) {
    return createElement(AppIcon, { ...props, ref, name, size })
  },
)

const NAMES: Record<string, AppIconName> = {
  flight: 'plane', lot: 'plane', plane: 'plane',
  car: 'car', samochód: 'car',
  train: 'train', pociąg: 'train',
  metro: 'metro', tram: 'tram', cable_car: 'cable-car', 'cable-car': 'cable-car',
  bus: 'bus', autobus: 'bus',
  ferry: 'ferry', prom: 'ferry',
  taxi: 'taxi', taksówka: 'taxi',
  scooter: 'scooter', 'tuk-tuk': 'tuk-tuk',
  walk: 'walk', pieszo: 'walk', bicycle: 'bicycle', bike: 'bicycle', rower: 'bicycle',
  helicopter: 'helicopter', motorcycle: 'motorcycle', mixed: 'mixed', route: 'route', other: 'transport-other',
}

const CACHE = new Map<AppIconName, TransportIcon>()

export function getTransportIcon(type?: string): TransportIcon {
  const name = NAMES[(type ?? '').trim().toLocaleLowerCase('pl-PL')] ?? (type ? NAMES[normalizeTransportType(type)] : 'route')
  const cached = CACHE.get(name)
  if (cached) return cached
  const icon = makeTransportIcon(name)
  CACHE.set(name, icon)
  return icon
}
