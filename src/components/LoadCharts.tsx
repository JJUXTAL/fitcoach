import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CATEGORIES, type LoadPoint, type WeekBucket } from '../lib/load'
import { fmtDate, fmtNum, fmtShortDate } from '../lib/format'

const axis = { fill: 'var(--ink3)', fontSize: 11 }
const tooltipStyle = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, color: 'var(--ink)', fontSize: 13 }

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink2">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  )
}

const fmtH = (h: number) => {
  const hh = Math.floor(h)
  const mm = Math.round((h - hh) * 60)
  return `${hh}:${String(mm).padStart(2, '0')} h`
}

/** Wochenumfang in Stunden, gestapelt nach Kategorie */
export function WeeklyVolumeChart({ data, target, height = 190 }: { data: WeekBucket[]; target?: number; height?: number }) {
  const used = CATEGORIES.filter((c) => data.some((d) => d[c.key] > 0))
  return (
    <div className="space-y-2">
      <Legend items={used} />
      <div style={{ height }} className="-ml-2">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="week" tickFormatter={(w) => fmtShortDate(w)} tick={axis} axisLine={false} tickLine={false} minTickGap={16} />
            <YAxis tick={axis} axisLine={false} tickLine={false} width={28} allowDecimals={false} />
            <Tooltip
              cursor={{ fill: 'var(--card2)' }}
              contentStyle={tooltipStyle}
              labelFormatter={(w) => `Woche ab ${fmtDate(String(w))}`}
              formatter={(v, name) => [fmtH(Number(v)), CATEGORIES.find((c) => c.key === name)?.label ?? String(name)]}
            />
            {used.map((c, i) => (
              <Bar
                key={c.key}
                dataKey={c.key}
                stackId="h"
                fill={c.color}
                stroke="var(--card)"
                strokeWidth={1}
                radius={i === used.length - 1 ? [4, 4, 0, 0] : 0}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      {target ? <p className="text-xs text-ink3">Wochenziel: {target} h</p> : null}
    </div>
  )
}

/** Fitness (CTL) und Ermüdung (ATL) – gleiche Einheit (TSS/Tag), eine Achse */
export function FormChart({ data, height = 170 }: { data: LoadPoint[]; height?: number }) {
  return (
    <div className="space-y-2">
      <Legend
        items={[
          { label: 'Fitness (42 T)', color: 'var(--s1)' },
          { label: 'Ermüdung (7 T)', color: 'var(--s2)' },
        ]}
      />
      <div style={{ height }} className="-ml-2">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={(t) => fmtShortDate(t)} tick={axis} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis tick={axis} axisLine={false} tickLine={false} width={28} allowDecimals={false} />
            <Tooltip
              cursor={{ stroke: 'var(--ink3)', strokeDasharray: '3 3' }}
              contentStyle={tooltipStyle}
              labelFormatter={(t) => fmtDate(Number(t))}
              formatter={(v, name) => [fmtNum(Number(v), 0), name === 'ctl' ? 'Fitness' : 'Ermüdung']}
            />
            <Line type="monotone" dataKey="ctl" stroke="var(--s1)" strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: 'var(--card)', strokeWidth: 2 }} isAnimationActive={false} />
            <Line type="monotone" dataKey="atl" stroke="var(--s2)" strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: 'var(--card)', strokeWidth: 2 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
