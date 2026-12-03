import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { WeightEntry } from '../db'
import { fmtDate, fmtNum, fmtShortDate, toDate } from '../lib/format'

/** Einzelne Serie: Gewicht über Zeit. Kein Legendenkasten – der Titel benennt die Serie. */
export function WeightChart({ entries, height = 180 }: { entries: WeightEntry[]; height?: number }) {
  const data = [...entries]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => ({ t: toDate(e.date).getTime(), kg: e.weightKg }))
  if (data.length < 2) {
    return <div className="flex h-24 items-center justify-center text-sm text-ink3">Mindestens zwei Einträge für den Verlauf</div>
  }
  const vals = data.map((d) => d.kg)
  const min = Math.floor(Math.min(...vals) - 1)
  const max = Math.ceil(Math.max(...vals) + 1)
  return (
    <div style={{ height }} className="-ml-2">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="wfill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.22} />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={['dataMin', 'dataMax']}
            tickFormatter={(t) => fmtShortDate(t)}
            tick={{ fill: 'var(--ink3)', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            minTickGap={24}
          />
          <YAxis
            domain={[min, max]}
            tick={{ fill: 'var(--ink3)', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={36}
            allowDecimals={false}
          />
          <Tooltip
            cursor={{ stroke: 'var(--ink3)', strokeDasharray: '3 3' }}
            contentStyle={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, color: 'var(--ink)' }}
            labelFormatter={(t) => fmtDate(Number(t))}
            formatter={(v) => [`${fmtNum(Number(v))} kg`, 'Gewicht']}
          />
          <Area
            type="monotone"
            dataKey="kg"
            stroke="var(--accent)"
            strokeWidth={2}
            fill="url(#wfill)"
            dot={data.length <= 30 ? { r: 3, fill: 'var(--accent)', stroke: 'var(--card)', strokeWidth: 2 } : false}
            isAnimationActive={false}
            activeDot={{ r: 5, fill: 'var(--accent)', stroke: 'var(--card)', strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
