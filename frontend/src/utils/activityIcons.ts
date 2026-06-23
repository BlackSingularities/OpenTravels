const ACTIVITY_ICONS: Record<string, string> = {
  muzeum: '🏛️',
  restauracja: '🍽️',
  jedzenie: '🍽️',
  atrakcja: '🎡',
  atrakcje: '🎡',
  sport: '🏃',
  zakupy: '🛍️',
  natura: '🌿',
  kultura: '🎭',
  wycieczka: '🎫',
  nocleg: '🏨',
  rozrywka: '🎵',
  inne: '📍',
}

export function getActivityIcon(category?: string) {
  const key = (category ?? '').trim().toLowerCase()
  return ACTIVITY_ICONS[key] ?? '📍'
}
