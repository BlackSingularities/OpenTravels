import viewBoxes from './iconViewBoxes.json'

type Category = keyof typeof viewBoxes

/** Pictures are drawn about this big on the 24 grid, so at `size` they fill the whole square. */
const PICTURE = 19.2
/** Signs (chevrons, close, plus, check…) are smaller than this and must not be blown up to a picture's size. */
const SIGN = 17

function box(category: Category, name: string): [number, number, number, number] {
  const boxes = viewBoxes[category] as Record<string, number[]>
  return (boxes[name] ?? (category === 'weather' ? [0, 0, 32, 32] : [0, 0, 24, 24])) as [number, number, number, number]
}

/** The view box cut to the drawing: icons have no margins of their own, spacing belongs to the layout. */
export function iconViewBox(category: Category, name: string, extraStroke = 0): string {
  const [x, y, width, height] = box(category, name)
  const extend = Math.max(0, extraStroke) / 2
  return [x - extend, y - extend, width + extend * 2, height + extend * 2].join(' ')
}

/** Width and height of an interface icon. A picture takes the whole `size` square; a sign keeps the
 *  scale of the pictures next to it and its frame hugs it, so it neither balloons nor brings back margins. */
export function iconFrame(name: string, size: number | string): { width: number | string; height: number | string } {
  const [, , width, height] = box('interface', name)
  if (Math.max(width, height) >= SIGN) return { width: size, height: size }
  const side = (length: number) => {
    const part = Number((length / PICTURE).toFixed(3))
    const px = Number(size)
    return Number.isFinite(px) ? Number((px * part).toFixed(2)) : `calc(${size} * ${part})`
  }
  return { width: side(width), height: side(height) }
}
