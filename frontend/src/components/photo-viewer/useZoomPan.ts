import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

/**
 * Zoom and pan for the photo viewer.
 *
 * The image is laid out at `natural × scale` CSS pixels (not CSS-scaled), so at
 * 100 % / 1:1 the browser draws real pixels without resampling. `x`/`y` move the
 * image centre away from the stage centre. `mode` remembers *why* the scale is
 * what it is: 'fit' and 'fill' are recomputed whenever the stage resizes (info
 * panel toggled, window resized), 'custom' keeps the scale and only re-clamps.
 */
export type ZoomMode = 'fit' | 'fill' | 'custom'

interface Size { w: number; h: number }

export interface ZoomPan {
  stageRef: React.RefObject<HTMLDivElement | null>
  scale: number
  x: number
  y: number
  rotation: number
  mode: ZoomMode
  fitScale: number
  fillScale: number
  minScale: number
  maxScale: number
  /** Image larger than the stage in at least one axis — pan is possible. */
  canPan: boolean
  dragging: boolean
  animate: boolean
  stage: Size
  natural: Size | null
  setNatural: (size: Size) => void
  fit: () => void
  fill: () => void
  zoomTo: (scale: number, at?: { x: number; y: number }) => void
  zoomBy: (factor: number, at?: { x: number; y: number }) => void
  rotate: (delta: 90 | -90) => void
  panTo: (x: number, y: number) => void
  /** Pointer handlers for the stage element. */
  handlers: {
    onPointerDown: (e: React.PointerEvent) => void
    onPointerMove: (e: React.PointerEvent) => void
    onPointerUp: (e: React.PointerEvent) => void
    onPointerCancel: (e: React.PointerEvent) => void
    onDoubleClick: (e: React.MouseEvent) => void
  }
  /** True when the last pointer sequence moved — lets a click handler ignore drags. */
  wasDrag: () => boolean
  /** The point (client coords) lies on the drawn image — a click there must not close the viewer. */
  isOverImage: (e: { clientX: number; clientY: number }) => boolean
}

const MAX_SCALE = 8

export function useZoomPan({ onSwipe }: { onSwipe?: (dir: 1 | -1) => void } = {}): ZoomPan {
  const stageRef = useRef<HTMLDivElement | null>(null)
  const [stage, setStage] = useState<Size>({ w: 0, h: 0 })
  const [natural, setNaturalState] = useState<Size | null>(null)
  const [view, setView] = useState({ scale: 1, x: 0, y: 0, rotation: 0, mode: 'fit' as ZoomMode })
  const [dragging, setDragging] = useState(false)
  const [animate, setAnimate] = useState(false)

  // rotated by 90/270 → the image occupies swapped axes on screen
  const turned = view.rotation % 180 !== 0
  const vis = natural ? (turned ? { w: natural.h, h: natural.w } : natural) : null
  const visRef = useRef(vis)
  visRef.current = vis
  const fitScale = vis && stage.w && stage.h ? Math.min(stage.w / vis.w, stage.h / vis.h) : 1
  const fillScale = vis && stage.w && stage.h ? Math.max(stage.w / vis.w, stage.h / vis.h) : 1
  const minScale = Math.min(fitScale, 1) * 0.5
  const maxScale = Math.max(MAX_SCALE, fitScale * 2)

  const clamp = useCallback((scale: number, x: number, y: number, v = vis, st = stage) => {
    if (!v) return { x: 0, y: 0 }
    const w = v.w * scale
    const h = v.h * scale
    const mx = Math.max(0, (w - st.w) / 2)
    const my = Math.max(0, (h - st.h) / 2)
    return { x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) }
  }, [vis, stage])

  // keep a ref of the latest values for the pointer/wheel handlers
  const live = useRef({ view, fitScale, fillScale, minScale, maxScale, clamp })
  live.current = { view, fitScale, fillScale, minScale, maxScale, clamp }

  useLayoutEffect(() => {
    const el = stageRef.current
    if (!el) return
    const measure = () => setStage({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // stage resized or image size known → recompute fit/fill, re-clamp custom
  useEffect(() => {
    if (!vis || !stage.w) return
    setView(v => {
      if (v.mode === 'fit') return { ...v, scale: fitScale, x: 0, y: 0 }
      if (v.mode === 'fill') return { ...v, scale: fillScale, x: 0, y: 0 }
      return { ...v, ...clamp(v.scale, v.x, v.y) }
    })
  }, [stage.w, stage.h, vis?.w, vis?.h, fitScale, fillScale]) // eslint-disable-line react-hooks/exhaustive-deps

  // buttons and keys glide; wheel, drag and pinch follow the hand directly
  const animTimer = useRef(0)
  const pulse = useCallback(() => {
    setAnimate(true)
    window.clearTimeout(animTimer.current)
    animTimer.current = window.setTimeout(() => setAnimate(false), 260)
  }, [])
  useEffect(() => () => window.clearTimeout(animTimer.current), [])

  const setNatural = useCallback((size: Size) => {
    setNaturalState(prev => (prev && prev.w === size.w && prev.h === size.h ? prev : size))
  }, [])

  const zoomTo = useCallback((target: number, at?: { x: number; y: number }, smooth = true) => {
    const { view: v, minScale: lo, maxScale: hi, clamp: cl } = live.current
    const scale = Math.max(lo, Math.min(hi, target))
    const px = at?.x ?? 0
    const py = at?.y ?? 0
    // keep the point under the cursor where it is
    const k = scale / v.scale
    const next = cl(scale, px - (px - v.x) * k, py - (py - v.y) * k)
    if (smooth) pulse()
    setView({ ...v, scale, ...next, mode: 'custom' })
  }, [pulse])

  const zoomBy = useCallback((factor: number, at?: { x: number; y: number }) => {
    zoomTo(live.current.view.scale * factor, at)
  }, [zoomTo])

  const fit = useCallback(() => { pulse(); setView(v => ({ ...v, scale: live.current.fitScale, x: 0, y: 0, mode: 'fit' })) }, [pulse])
  const fill = useCallback(() => { pulse(); setView(v => ({ ...v, scale: live.current.fillScale, x: 0, y: 0, mode: 'fill' })) }, [pulse])
  const rotate = useCallback((delta: 90 | -90) => {
    pulse()
    setView(v => ({ ...v, rotation: (v.rotation + delta + 360) % 360, x: 0, y: 0, mode: v.mode === 'custom' ? 'fit' : v.mode }))
  }, [pulse])
  const panTo = useCallback((x: number, y: number) => {
    setView(v => ({ ...v, ...live.current.clamp(v.scale, x, y) }))
  }, [])

  // wheel zoom towards the cursor — a non-passive listener so the page never scrolls
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const at = { x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2 }
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      const factor = Math.exp(-Math.max(-300, Math.min(300, delta)) * 0.0022)
      zoomTo(live.current.view.scale * factor, at, false)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomTo])

  // ── pointers: drag to pan, two fingers to pinch, swipe to change photo ──
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{
    startX: number; startY: number; viewX: number; viewY: number; moved: boolean
    pinchDist?: number; pinchScale?: number; pinchMid?: { x: number; y: number }
  } | null>(null)
  const lastDrag = useRef(false)

  const local = (e: { clientX: number; clientY: number }) => {
    const rect = stageRef.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2 }
  }

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    if ((e.target as HTMLElement).closest('button, a, input, .pv-navigator')) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    stageRef.current?.setPointerCapture(e.pointerId)
    const v = live.current.view
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      gesture.current = {
        startX: 0, startY: 0, viewX: v.x, viewY: v.y, moved: true,
        pinchDist: Math.hypot(a.x - b.x, a.y - b.y), pinchScale: v.scale,
        pinchMid: local({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 }),
      }
    } else {
      gesture.current = { startX: e.clientX, startY: e.clientY, viewX: v.x, viewY: v.y, moved: false }
    }
    lastDrag.current = false
  }, [])

  // the image itself has pointer-events: none, so hit-test it against the laid-out frame
  const isOverImage = useCallback((e: { clientX: number; clientY: number }) => {
    const el = stageRef.current
    const { view: v } = live.current
    if (!el || !visRef.current) return true // not measured yet — never treat as backdrop
    const p = local(e)
    const w = visRef.current.w * v.scale
    const h = visRef.current.h * v.scale
    return Math.abs(p.x - v.x) <= w / 2 && Math.abs(p.y - v.y) <= h / 2
  }, [])

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    // hover: magnifier only over the photo, plain arrow over the backdrop (a click there closes)
    if (!gesture.current && e.pointerType === 'mouse') {
      stageRef.current?.classList.toggle('over-img', isOverImage(e))
    }
    if (!pointers.current.has(e.pointerId) || !gesture.current) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = gesture.current
    if (pointers.current.size >= 2 && g.pinchDist) {
      const [a, b] = [...pointers.current.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      const { minScale: lo, maxScale: hi, clamp: cl } = live.current
      const scale = Math.max(lo, Math.min(hi, (g.pinchScale ?? 1) * dist / g.pinchDist))
      const mid = g.pinchMid!
      const k = scale / (g.pinchScale ?? 1)
      setView(v => ({ ...v, scale, ...cl(scale, mid.x - (mid.x - g.viewX) * k, mid.y - (mid.y - g.viewY) * k), mode: 'custom' }))
      return
    }
    const dx = e.clientX - g.startX
    const dy = e.clientY - g.startY
    if (!g.moved && Math.hypot(dx, dy) > 4) {
      g.moved = true
      setDragging(true)
    }
    if (g.moved) {
      const v = live.current.view
      setView({ ...v, ...live.current.clamp(v.scale, g.viewX + dx, g.viewY + dy) })
    }
  }, [isOverImage])

  const end = useCallback((e: React.PointerEvent) => {
    const g = gesture.current
    pointers.current.delete(e.pointerId)
    if (pointers.current.size > 0) return
    gesture.current = null
    setDragging(false)
    if (!g) return
    lastDrag.current = g.moved
    // horizontal swipe while the whole frame is visible → next/previous photo
    const { view: v, fitScale: fs } = live.current
    if (onSwipe && g.moved && !g.pinchDist && v.scale <= fs * 1.02) {
      const dx = e.clientX - g.startX
      const dy = e.clientY - g.startY
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) onSwipe(dx < 0 ? 1 : -1)
    }
  }, [onSwipe])

  const onDoubleClick = useCallback((e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button, a, .pv-navigator')) return
    const { view: v, fitScale: fs } = live.current
    if (v.scale <= fs * 1.02) {
      // from the whole frame to real pixels at the clicked point (or 2× a small frame)
      const target = fs >= 1 ? fs * 2 : 1
      zoomTo(target, local(e))
    } else {
      fit()
    }
  }, [zoomTo, fit])

  const v = view
  const canPan = !!vis && (vis.w * v.scale > stage.w + 1 || vis.h * v.scale > stage.h + 1)

  return {
    stageRef,
    scale: v.scale, x: v.x, y: v.y, rotation: v.rotation, mode: v.mode,
    fitScale, fillScale, minScale, maxScale, canPan, dragging, animate,
    stage, natural, setNatural,
    fit, fill, zoomTo: (s, at) => zoomTo(s, at), zoomBy, rotate, panTo,
    handlers: { onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end, onDoubleClick },
    wasDrag: () => lastDrag.current,
    isOverImage,
  }
}
