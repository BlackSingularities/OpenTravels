export const AI_CREDITS_PER_USD = 100

export function usdToAiCredits(value?: number | null) {
  return Math.max(0, Math.round((value ?? 0) * AI_CREDITS_PER_USD))
}

export function aiCreditsToUsd(value: number) {
  return Math.max(0, value) / AI_CREDITS_PER_USD
}

export function formatAiCredits(value?: number | null) {
  return usdToAiCredits(value).toLocaleString('pl-PL')
}
