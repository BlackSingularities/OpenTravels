export function syncBrandFavicon(dark: boolean) {
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  const filename = dark ? 'brand-mark-night.svg' : 'brand-mark.svg'
  if (icon) icon.href = import.meta.env.BASE_URL + filename
}
