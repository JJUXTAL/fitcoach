import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Wellness } from '../db'
import { fmtDate, fmtNum, fmtShortDate, toDate } from '../lib/format'

const axis = { fill: 'var(--ink3)', fontSize: 11 }
const tooltipStyle = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, color: 'var(--ink)', fontSize: 13 }

type Key = 'hrv' | 'restingHR' | 'sleepH'

/** Eine Kennzahl über die Zeit; optional mit Normalbereich als Band */
export function WellnessChart({
  data,
  field,
  unit,
  color,
  band,
  bars,
  height = 150,
}: {
  data: Wellness[]
  field: Key
  unit: string
  color: string
  band?: [number, number] | null
  bars?: boolean
  height?: number
}) {
  const rows = data
    .map((w) => ({ t: toDate(w.date).getTime(), v: field === 'sleepH' ? (w.sleepSecs ? w.sleepSecs / 3600 : undefined) : w[field] }))
    .filter((r) => r.v != null)
  if (rows.length < 2) return <div className="flex h-20 items-center justify-center text-sm text-ink3">Noch zu wenige Werte</div>
  const vals = rows.map((r) => r.v as number)
  const lo = Math.floor(Math.min(...vals, band?.[0] ?? Infinity) * 0.95)
  const hi = Math.ceil(Math.max(...vals, band?.[1] ?? -Infinity) * 1.05)
  const fmt = (v: number) => (field === 'sleepH' ? `${Math.floor(v)}:${String(Math.round((v % 1) * 60)).padStart(2, '0')} h` : `${fmtNum(v, 0)} ${unit}`)
  const common = (
    <>
      <CartesianGrid vertical={false} stroke="var(--line)" />
      <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={(t) => fmtShortDate(t)} tick={axis} axisLine={false} tickLine={false} minTickGap={24} />
      <YAxis domain={bars ? [0, hi] : [lo, hi]} tick={axis} axisLine={false} tickLine={false} width={30} allowDecimals={false} />
      <Tooltip cursor={bars ? { fill: 'var(--card2)' } : { stroke: 'var(--ink3)', strokeDasharray: '3 3' }} contentStyle={tooltipStyle} labelFormatter={(t) => fmtDate(Number(t))} formatter={(v) => [fmt(Number(v)), '']} separator="" />
    </>
  )
  return (
    <div style={{ height }} className="-ml-2">
      <ResponsiveContainer width="100%" height="100%">
        {bars ? (
          <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            {common}
            <Bar dataKey="v" fill={color} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        ) : (
          <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            {common}
            {band && <ReferenceArea y1={band[0]} y2={band[1]} fill={color} fillOpacity={0.12} stroke="none" ifOverflow="extendDomain" />}
            <Line type="monotone" dataKey="v" stroke={color} strokeWidth={2} dot={rows.length <= 40 ? { r: 2.5, fill: color, stroke: 'var(--card)', strokeWidth: 1.5 } : false} activeDot={{ r: 4, stroke: 'var(--card)', strokeWidth: 2 }} isAnimationActive={false} />
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  )
}
