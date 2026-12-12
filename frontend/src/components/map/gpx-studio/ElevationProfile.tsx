import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { axisStyle, chartTooltipStyle, useChartPalette } from '../../../config/chartTheme'
import type { LatLng } from './model'
import { t } from '../../../i18n'

interface Props {
  series: { km: number; ele: number; at: LatLng }[]
  onHover: (at: LatLng | null) => void
}

/** Height over distance; hovering moves a marker along the track on the map. */
export default function ElevationProfile({ series, onHover }: Props) {
  const palette = useChartPalette()
  if (series.length < 2) {
    return <div className="gs-empty">{t('Profil wysokości pojawi się dla odcinków wyznaczonych po drogach, ścieżkach lub torach.')}</div>
  }
  const color = palette.seriesAt(1)
  return (
    <div className="gs-elevation">
      <ResponsiveContainer width="100%" height={120}>
        <AreaChart
          data={series}
          margin={{ top: 6, right: 6, bottom: 0, left: -18 }}
          onMouseMove={(s: { activeTooltipIndex?: number | string | null }) => {
            const i = typeof s?.activeTooltipIndex === 'number' ? s.activeTooltipIndex : Number(s?.activeTooltipIndex)
            onHover(Number.isFinite(i) && series[i] ? series[i].at : null)
          }}
          onMouseLeave={() => onHover(null)}
        >
          <defs>
            <linearGradient id="gs-ele" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.45} />
              <stop offset="100%" stopColor={color} stopOpacity={0.05} />
            </linearGradient>
          </defs>
          <XAxis dataKey="km" type="number" domain={['dataMin', 'dataMax']} tick={axisStyle} tickFormatter={v => `${v} km`} />
          <YAxis dataKey="ele" tick={axisStyle} width={44} tickFormatter={v => `${v}`} domain={['auto', 'auto']} />
          <Tooltip
            contentStyle={chartTooltipStyle}
            formatter={(v) => [`${v} m n.p.m.`, t('Wysokość')]}
            labelFormatter={(v) => `${v} km`}
          />
          <Area type="monotone" dataKey="ele" stroke={color} strokeWidth={2} fill="url(#gs-ele)" isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
