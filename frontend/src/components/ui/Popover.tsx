import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

export type PopoverAlign = 'start' | 'end' | 'center'

interface Props {
  /** The element the panel is anchored to. */
  anchor: RefObject<HTMLElement | null>
  open: boolean
  onClose: () => void
  align?: PopoverAlign
  /** Preferred side; flips automatically when there is no room. */
  side?: 'bottom' | 'top'
  className?: string
  width?: number
  label?: string
  children: ReactNode
}

const GAP = 6
const MARGIN = 8

/**
 * One anchored panel for the whole app: portalled to <body> (so it escapes the
 * top bar, map overlays and `overflow: hidden` scrollers), flipped and clamped
 * to the viewport, closed on outside click, Escape, scroll and resize.
 *
 * Using fixed coordinates instead of absolute positioning is what keeps filter
 * dropdowns from being clipped or pushed off-screen — the bug this replaces.
 */
export default function Popover({
  anchor, open, onClose, align = 'start', side = 'bottom',
  className, width, label, children,
}: Props) {
  const panelRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight: number; minWidth: number } | null>(null)

  useLayoutEffect(() => {
    if (!open) { setPos(null); return }
    const place = () => {
      const a = anchor.current
      const panel = panelRef.current
      if (!a) return
      const r = a.getBoundingClientRect()
      const vw = window.innerWidth
      const vh = window.innerHeight
      const pw = width ?? panel?.offsetWidth ?? 260
      const ph = panel?.offsetHeight ?? 240

      const below = vh - r.bottom - GAP - MARGIN
      const above = r.top - GAP - MARGIN
      const flip = side === 'top' ? above > 140 || above >= below : below < Math.min(ph, 180) && above > below
      const maxHeight = Math.max(140, flip ? above : below)
      const top = flip ? Math.max(MARGIN, r.top - GAP - Math.min(ph, maxHeight)) : r.bottom + GAP

      let left = align === 'end' ? r.right - pw : align === 'center' ? r.left + r.width / 2 - pw / 2 : r.left
      left = Math.min(Math.max(MARGIN, left), Math.max(MARGIN, vw - pw - MARGIN))

      setPos({ top, left, maxHeight, minWidth: Math.min(r.width, vw - MARGIN * 2) })
    }
    place()
    // A second pass once the panel has real dimensions (first paint measures 0).
    const raf = requestAnimationFrame(place)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, anchor, align, side, width])

  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      const t = e.target as Node
      if (panelRef.current?.contains(t) || anchor.current?.contains(t)) return
      onClose()
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    document.addEventListener('pointerdown', onPointer, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, onClose, anchor])

  if (!open) return null

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label={label}
      className={`pop-panel${className ? ` ${className}` : ''}`}
      style={{
        top: pos?.top ?? -9999,
        left: pos?.left ?? -9999,
        width: width ? `${width}px` : undefined,
        minWidth: pos?.minWidth,
        maxHeight: pos?.maxHeight,
        visibility: pos ? 'visible' : 'hidden',
      }}
    >
      {children}
    </div>,
    document.body,
  )
}
