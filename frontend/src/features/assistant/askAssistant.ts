/** Address of the Assistant with a prepared message about one trip. */
export const askAssistant = (travelId: string, prompt: string) =>
  `/assistant?travel=${encodeURIComponent(travelId)}&prompt=${encodeURIComponent(prompt)}`
