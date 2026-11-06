import { mediaUrl } from '../config/env'

export function imgUrl(path?: string | null | unknown): string | undefined {
  if (!path || typeof path !== 'string') return undefined
  // Legacy ticket images are served from a separate protected static mount.
  // Both routes need the application base prefix in production (/travels).
  if (path.startsWith('/api/images/') || path.startsWith('/api/tickets/') || path.startsWith('/api/library/media/')) return mediaUrl(path)
  const normalized = path.replace(/\\/g, '/')
  const prefix = normalized.indexOf('assets/images/')
  if (prefix !== -1) {
    return mediaUrl(`/api/images/${normalized.slice(prefix + 'assets/images/'.length)}`)
  }
  return path
}

export function modelUrl(path?: string | null): string | undefined {
  if (!path) return undefined
  if (path.startsWith('/api/models3d/')) return mediaUrl(path)
  const normalized = path.replace(/\\/g, '/')
  const prefix = normalized.indexOf('assets/3d/')
  if (prefix !== -1) {
    return mediaUrl(`/api/models3d/${normalized.slice(prefix + 'assets/3d/'.length)}`)
  }
  return path
}
