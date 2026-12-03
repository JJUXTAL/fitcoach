import { HeartPulse, Moon, Activity } from 'lucide-react'
import type { Recovery } from '../lib/recovery'
import { fmtDate, fmtNum, isoDay } from '../lib/format'
import { Card, cx } from './ui'

export function RecoveryCard({ r, onClick }: { r: Recovery; onClick?: () => void }) {
  const ring = r.tone === 'good' ? '#34c759' : r.tone === 'neutral' ? '#ff9f0a' : '#ff453a'
  const C = 2 * Math.PI * 26
  return (
    <Card onClick={onClick} className="space-y-3">
      <div className="flex items-center gap-4">
        <div className="relative h-16 w-16 shrink-0">
          <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90">
            <circle cx="32" cy="32" r="26" fill="none" stroke="var(--card2)" strokeWidth="7" />
            <circle cx="32" cy="32" r="26" fill="none" stroke={ring} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(r.score / 100) * C} ${C}`} />
          </svg>
          <span className="tabular absolute inset-0 flex items-center justify-center text-lg font-bold">{r.score}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-ink2">Erholung {r.date === isoDay() ? 'heute' : `vom ${fmtDate(r.date)}`}</div>
          <div className="font-semibold">{r.label}</div>
          <div className="text-[13px] text-ink3">{r.reasons.join(' · ')}</div>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <Mini icon={<Activity size={14} />} label="HRV" value={r.hrv ? `${Math.round(r.hrv)} ms` : '–'} sub={r.hrvBase ? `normal ${Math.round(r.hrvBase.mean - r.hrvBase.sd)}–${Math.round(r.hrvBase.mean + r.hrvBase.sd)}` : undefined} warn={r.hrvStatus === 'niedrig'} />
        <Mini icon={<HeartPulse size={14} />} label="Ruhepuls" value={r.rhr ? `${Math.round(r.rhr)}` : '–'} sub={r.rhrBase ? `Ø ${Math.round(r.rhrBase.mean)}` : undefined} warn={!!(r.rhr && r.rhrBase && r.rhr - r.rhrBase.mean >= 5)} />
        <Mini icon={<Moon size={14} />} label="Schlaf" value={r.sleepH ? `${Math.floor(r.sleepH)}:${String(Math.round((r.sleepH % 1) * 60)).padStart(2, '0')} h` : '–'} sub={r.sleepScore ? `Score ${fmtNum(r.sleepScore, 0)}` : undefined} warn={!!(r.sleepH && r.sleepH < 6)} />
      </div>
    </Card>
  )
}

function Mini({ icon, label, value, sub, warn }: { icon: React.ReactNode; label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className="rounded-xl bg-card2 px-2 py-2">
      <div className="flex items-center justify-center gap-1 text-[11px] text-ink3">
        {icon}
        {label}
      </div>
      <div className={cx('tabular text-[15px] font-bold', warn && 'text-[#ff453a]')}>{value}</div>
      {sub && <div className="text-[10px] text-ink3">{sub}</div>}
    </div>
  )
}
