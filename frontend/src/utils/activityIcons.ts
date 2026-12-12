import { Bed, Dumbbell, Landmark, MapPin, Music2, ShoppingBag, Ticket, Trees, Utensils, type LucideIcon } from '../components/icons/symbols'

const ACTIVITY_ICONS: Record<string, LucideIcon> = {
  muzeum: Landmark,
  restauracja: Utensils,
  jedzenie: Utensils,
  atrakcja: MapPin,
  atrakcje: MapPin,
  sport: Dumbbell,
  zakupy: ShoppingBag,
  natura: Trees,
  kultura: Landmark,
  wycieczka: Ticket,
  nocleg: Bed,
  rozrywka: Music2,
  inne: MapPin,
}

export function getActivityIcon(category?: string): LucideIcon {
  const key = (category ?? '').trim().toLowerCase()
  return ACTIVITY_ICONS[key] ?? MapPin
}
