import { t } from '../../i18n'

/** Address of the Assistant with a prepared message about one trip. */
export const askAssistant = (travelId: string, prompt: string) =>
  `/assistant?travel=${encodeURIComponent(travelId)}&prompt=${encodeURIComponent(prompt)}`

/** The Assistant with the start of a request for a new trip. */
export const planTripHref = () => `/assistant?prompt=${encodeURIComponent(t('Zaplanuj wyjazd: '))}`
