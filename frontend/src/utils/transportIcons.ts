import { createElement, forwardRef, type ForwardRefExoticComponent, type RefAttributes, type SVGProps } from 'react'
import AppIcon, { type AppIconName } from '../components/icons/AppIcon'

type TransportIcon = ForwardRefExoticComponent<
  Omit<SVGProps<SVGSVGElement>, 'name'> & { size?: number | string } & RefAttributes<SVGSVGElement>
>

const makeTransportIcon = (name: AppIconName): TransportIcon => forwardRef<SVGSVGElement, Omit<SVGProps<SVGSVGElement>, 'name'> & { size?: number | string }>(
  function TransportIconComponent({ size = 20, ...props }, ref) {
    return createElement(AppIcon, { ...props, ref, name, size })
  },
)

const NAMES: Record<string, AppIconName> = {
  flight: 'plane', lot: 'plane',
  car: 'car', samochód: 'car',
  train: 'train', pociąg: 'train',
  metro: 'metro', tram: 'tram', cable_car: 'cable-car',
  bus: 'bus', autobus: 'bus',
  ferry: 'ferry', prom: 'ferry',
  taxi: 'taxi', taksówka: 'taxi',
  scooter: 'scooter', 'tuk-tuk': 'tuk-tuk',
  walk: 'walk', pieszo: 'walk', bicycle: 'bicycle', rower: 'bicycle',
  mixed: 'mixed', other: 'route',
}

const CACHE = new Map<AppIconName, TransportIcon>()

export function getTransportIcon(type?: string): TransportIcon {
  const name = NAMES[(type ?? '').toLocaleLowerCase('pl-PL')] ?? 'route'
  const cached = CACHE.get(name)
  if (cached) return cached
  const icon = makeTransportIcon(name)
  CACHE.set(name, icon)
  return icon
}
