import { useUIStore } from '../stores/uiStore'

/**
 * Shared chart palette and mark styling.
 *
 * The two colour sets are the same eight hues stepped for their surface, not
 * two unrelated palettes. Both were checked with the dataviz validator against
 * this app's actual chart surfaces (`#ffffff` light, `#1e293b` dark): lightness
 * band, chroma floor, adjacent CVD separation (worst ΔE 9.1 light / 8.4 dark)
 * and normal-vision separation all pass. A few slots sit below 3:1 contrast, so
 * charts using them must carry visible labels or a table view — never colour
 * alone.
 *
 * Assign slots in order and never cycle: a ninth series folds into "Inne" or
 * gets its own small multiple.
 */
export const CHART_SERIES_LIGHT = [
  '#2a78d6', // blue
  '#eb6834', // orange
  '#1baf7a', // aqua
  '#eda100', // yellow
  '#e87ba4', // magenta
  '#008300', // green
  '#4a3aa7', // violet
  '#e34948', // red
] as const

export const CHART_SERIES_DARK = [
  '#3987e5',
  '#d95926',
  '#199e70',
  '#c98500',
  '#d55181',
  '#008300',
  '#9085e9',
  '#e66767',
] as const

/** Single hue, light → dark. For magnitude (heatmaps, intensity scales). */
export const SEQUENTIAL_LIGHT = ['#e7f0fb', '#c2dbf5', '#8fbdec', '#5b9ee2', '#2a78d6', '#1d5599'] as const
export const SEQUENTIAL_DARK = ['#16283f', '#1d3a5c', '#255081', '#2e69a9', '#3987e5', '#6ba7ec'] as const

export const chartTooltipStyle = {
  background: 'var(--bg-tertiary)',
  border: '1px solid var(--border-color)',
  borderRadius: 8,
  fontSize: 12,
  color: 'var(--text-primary)',
}

export const axisStyle = { fontSize: 10, fill: 'var(--text-muted)' }

export const gridStyle = { stroke: 'var(--border-light)', strokeDasharray: '' }

/** Stat-card gradient classes already defined in index.css. */
export const GRADIENT_CYCLE = [
  'gradient-primary', 'gradient-secondary', 'gradient-tertiary',
  'gradient-quaternary', 'gradient-quinary', 'gradient-senary',
] as const

export interface ChartPalette {
  series: readonly string[]
  sequential: readonly string[]
  /** Colour of the surface the marks sit on — the 2px spacer between fills. */
  surface: string
  seriesAt: (index: number) => string
  /** Position 0..1 on the sequential ramp. */
  scale: (t: number) => string
}

function buildPalette(dark: boolean): ChartPalette {
  const series = dark ? CHART_SERIES_DARK : CHART_SERIES_LIGHT
  const sequential = dark ? SEQUENTIAL_DARK : SEQUENTIAL_LIGHT
  return {
    series,
    sequential,
    surface: dark ? '#1e293b' : '#ffffff',
    // Past the eighth slot the caller should have folded into "Inne"; clamping
    // beats cycling, which would hand two entities the same colour.
    seriesAt: index => series[Math.min(Math.max(index, 0), series.length - 1)],
    scale: t => sequential[Math.min(sequential.length - 1, Math.max(0, Math.round(t * (sequential.length - 1))))],
  }
}

const LIGHT_PALETTE = buildPalette(false)
const DARK_PALETTE = buildPalette(true)

export function useChartPalette(): ChartPalette {
  const dark = useUIStore(s => s.darkMode)
  return dark ? DARK_PALETTE : LIGHT_PALETTE
}
