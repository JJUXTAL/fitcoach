import { ExternalLink } from 'lucide-react'
import { youtubeLink, type Exercise } from '../lib/exercises'

/** Erklärung einer Übung: Nutzen, Ausführung, Tipps, Gerät, Video-Suche */
export function ExerciseInfo({ e }: { e: Exercise }) {
  return (
    <div className="space-y-2 text-[14px] text-ink2">
      <p className="text-ink">{e.why}</p>
      <div>
        <p className="font-semibold text-ink">Ausführung</p>
        <ol className="list-decimal space-y-0.5 pl-5">
          {e.how.map((h, j) => (
            <li key={j}>{h}</li>
          ))}
        </ol>
      </div>
      <div>
        <p className="font-semibold text-ink">Tipps</p>
        <ul className="list-disc space-y-0.5 pl-5">
          {e.tips.map((h, j) => (
            <li key={j}>{h}</li>
          ))}
        </ul>
      </div>
      <p className="text-[13px]">Gerät: {e.equipment.length ? e.equipment.join(', ') : 'ohne'} · Bereich: {e.group}</p>
      <a href={youtubeLink(e)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-accent">
        Video-Anleitung suchen <ExternalLink size={14} />
      </a>
    </div>
  )
}
