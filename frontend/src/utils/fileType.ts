const IMAGE_EXTENSIONS = new Set([
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'avif', 'svg', 'heic', 'heif',
])

// Many browsers (especially Chrome/Edge on Windows) leave `file.type` empty
// for HEIC/HEIF photos because the OS has no registered MIME type for them —
// falling back to the extension is the only way to still recognize them.
export function isImageFile(file: File): boolean {
  if (file.type) return file.type.startsWith('image/')
  const ext = file.name.split('.').pop()?.toLowerCase()
  return !!ext && IMAGE_EXTENSIONS.has(ext)
}
