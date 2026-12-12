import { useEffect, useState } from 'react'
import { locale, t } from '../../i18n'

interface Bins { r: number[]; g: number[]; b: number[]; l: number[]; total: number; mean: number; dark: number; bright: number }

/** RGB + luminance histogram computed in the browser from a small copy of the
 *  frame (the preview, same-origin and signed, so the canvas stays readable). */
export function useHistogram(src: string | undefined): Bins | null {
  const [bins, setBins] = useState<Bins | null>(null)
  useEffect(() => {
    setBins(null)
    if (!src) return
    let cancelled = false
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      if (cancelled) return
      try {
        const max = 240
        const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
        const w = Math.max(1, Math.round(img.naturalWidth * k))
        const h = Math.max(1, Math.round(img.naturalHeight * k))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) return
        ctx.drawImage(img, 0, 0, w, h)
        const data = ctx.getImageData(0, 0, w, h).data
        const r = new Array(256).fill(0), g = new Array(256).fill(0), b = new Array(256).fill(0), l = new Array(256).fill(0)
        let sum = 0
        for (let i = 0; i < data.length; i += 4) {
          const R = data[i], G = data[i + 1], B = data[i + 2]
          r[R]++; g[G]++; b[B]++
          const Y = Math.round(0.2126 * R + 0.7152 * G + 0.0722 * B)
          l[Y]++
          sum += Y
        }
        const total = w * h
        setBins({
          r, g, b, l, total,
          mean: sum / total,
          dark: (l[0] + l[1] + l[2]) / total,
          bright: (l[253] + l[254] + l[255]) / total,
        })
      } catch {
        setBins(null) // a tainted canvas or decode failure: no histogram, no error
      }
    }
    img.src = src
    return () => { cancelled = true }
  }, [src])
  return bins
}

function path(values: number[], peak: number, w: number, h: number, closed: boolean): string {
  const step = w / 255
  let d = closed ? `M0,${h}` : ''
  values.forEach((v, i) => {
    const y = h - Math.min(1, Math.sqrt(v / peak)) * h
    d += `${i === 0 && !closed ? 'M' : 'L'}${(i * step).toFixed(1)},${y.toFixed(1)}`
  })
  if (closed) d += `L${w},${h}Z`
  return d
}

export default function Histogram({ src }: { src?: string }) {
  const bins = useHistogram(src)
  const W = 256, H = 72
  if (!bins) return <div className="pv-histogram pv-histogram-empty" aria-hidden="true" />
  // the peak ignores the two extreme bins, otherwise a clipped sky flattens the rest
  const inner = (a: number[]) => Math.max(...a.slice(2, 254))
  const peak = Math.max(inner(bins.l), inner(bins.r), inner(bins.g), inner(bins.b), 1)
  const pct = (v: number) => `${(v * 100).toLocaleString(locale, { maximumFractionDigits: 1 })}%`
  return (
    <figure className="pv-histogram-wrap">
      <svg className="pv-histogram" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={t('Histogram jasności i kanałów RGB')}>
        <path d={path(bins.l, peak, W, H, true)} className="pv-hist-luma" />
        <path d={path(bins.r, peak, W, H, false)} className="pv-hist-r" />
        <path d={path(bins.g, peak, W, H, false)} className="pv-hist-g" />
        <path d={path(bins.b, peak, W, H, false)} className="pv-hist-b" />
      </svg>
      <figcaption className="pv-histogram-legend">
        <span>{t('Średnia jasność')} <strong>{Math.round(bins.mean / 2.55)}%</strong></span>
        <span className={bins.dark > 0.02 ? 'pv-warn' : ''}>{t('Cienie 0')} <strong>{pct(bins.dark)}</strong></span>
        <span className={bins.bright > 0.02 ? 'pv-warn' : ''}>{t('Światła 255')} <strong>{pct(bins.bright)}</strong></span>
      </figcaption>
    </figure>
  )
}
