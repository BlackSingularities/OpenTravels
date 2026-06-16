import { mediaUrl } from '../config/env'

export function imgUrl(path?: string | null): string | undefined {
  if (!path) return undefined
  // Already an API path
  if (path.startsWith('/api/images/')) return mediaUrl(path)
  // Legacy relative path (shouldn't happen after backend rewrite, but just in case)
  const normalized = path.replace(/\\/g, '/')
  const prefix = normalized.indexOf('assets/images/')
  if (prefix !== -1) {
    return mediaUrl(`/api/images/${normalized.slice(prefix + 'assets/images/'.length)}`)
  }
  return path
}
