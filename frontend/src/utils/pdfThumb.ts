import { withBase } from '../config/env'

export const isPdfUrl = (url: string) => url.split('?')[0].toLowerCase().endsWith('.pdf')

/** First page of a stored PDF as an image. The file's own signature opens it;
 *  addresses outside the app have no preview. */
export function pdfThumbUrl(url: string): string | undefined {
  const [path, query = ''] = url.split('?')
  const signed = new URLSearchParams(query)
  const expires = signed.get('expires'), sig = signed.get('sig')
  if (!path.startsWith('/api/') || !expires || !sig) return undefined
  return withBase(`/api/pdf-thumb?${new URLSearchParams({ path, expires, sig })}`)
}
