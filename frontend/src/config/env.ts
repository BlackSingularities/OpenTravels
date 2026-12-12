// Bazowa ścieżka aplikacji — w dev to "/", w produkcji ustawiana przez Vite `base`
// (np. "/travels/" gdy appka jest wystawiona pod tym prefiksem przez reverse proxy).
export const BASE_PATH = import.meta.env.BASE_URL // zawsze kończy się na "/"

export const API_BASE = `${BASE_PATH}api`

export const withBase = (path: string) => `${BASE_PATH.replace(/\/$/, '')}${path}`

// Dopisuje prefiks aplikacji do ścieżki względnej zwróconej przez backend (np. "/api/images/x.jpg").
export const mediaUrl = (path?: string | null): string | undefined => {
  if (!path) return undefined
  if (/^(https?:|data:|blob:)/.test(path)) return path
  return withBase(path)
}
