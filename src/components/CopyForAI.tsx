import { useEffect, useState } from 'react'
import { Check, Copy, Share } from 'lucide-react'
import { buildChatContext, EXPORT_PROMPT } from '../lib/chatContext'
import { useSettings } from '../lib/settings'
import { Card, Segmented } from './ui'

type Range = '90' | '365' | '730'

/**
 * Daten für eine externe KI-App (Copilot, Claude …) kopieren oder teilen.
 * Der Text wird vorab erzeugt, damit Kopieren/Teilen direkt im Tipp passiert (Safari verlangt das).
 */
export function CopyForAI() {
  const s = useSettings()
  const [range, setRange] = useState<Range>(() => (localStorage.getItem('fitcoach-ai-range') as Range) || '365')
  const [text, setText] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const sKey = JSON.stringify(s)
  useEffect(() => {
    let alive = true
    setText(null)
    buildChatContext(s, Number(range)).then((ctx) => alive && setText(EXPORT_PROMPT + ctx))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sKey, range])

  const flash = (msg: string) => {
    setError(null)
    setDone(msg)
    setTimeout(() => setDone(null), 2500)
  }

  const copy = async () => {
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      flash('Kopiert – jetzt in Copilot oder Claude einfügen')
    } catch {
      setError('Kopieren nicht möglich – bitte „Teilen“ verwenden.')
    }
  }

  const canShareFile = typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] })

  const share = async () => {
    if (!text) return
    try {
      const file = new File([text], `fitcoach-daten-${new Date().toISOString().slice(0, 10)}.txt`, { type: 'text/plain' })
      if (canShareFile) await navigator.share({ files: [file], title: 'FitCoach-Daten' })
      else await navigator.share({ text, title: 'FitCoach-Daten' })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError('Teilen nicht möglich – bitte „Kopieren“ verwenden.')
    }
  }

  const kb = text ? Math.round(new Blob([text]).size / 1024) : null
  const btn = 'flex flex-1 items-center justify-center gap-2 rounded-xl bg-card2 py-2.5 text-[15px] font-semibold text-accent active:opacity-70 disabled:opacity-40'

  return (
    <Card className="space-y-3">
      <div>
        <p className="font-semibold text-ink">Daten für Copilot oder Claude</p>
        <p className="mt-0.5 text-[13px] text-ink2">
          Kopiert deine Daten samt Anleitung. In der Copilot- oder Claude-App einfügen (oder die Datei anhängen) und dort Fragen stellen – ohne Zusatzkosten.
        </p>
      </div>
      <Segmented<Range>
        value={range}
        onChange={(v) => {
          setRange(v)
          localStorage.setItem('fitcoach-ai-range', v)
        }}
        options={[
          { value: '90', label: '90 Tage' },
          { value: '365', label: '1 Jahr' },
          { value: '730', label: '2 Jahre' },
        ]}
      />
      <div className="flex gap-2">
        <button type="button" className={btn} disabled={!text} onClick={copy}>
          {done ? <Check size={18} /> : <Copy size={18} />} Kopieren
        </button>
        {typeof navigator.share === 'function' && (
          <button type="button" className={btn} disabled={!text} onClick={share}>
            <Share size={18} /> {canShareFile ? 'Als Datei teilen' : 'Teilen'}
          </button>
        )}
      </div>
      <p className="text-[12px] text-ink3">
        {done ? <span className="text-accent">{done}</span> : error ? <span className="text-red-500">{error}</span> : kb != null ? `Umfang: ca. ${kb} KB. Ist der Text für Copilot zu lang, kürzeren Zeitraum wählen oder als Datei teilen.` : 'Daten werden vorbereitet …'}
      </p>
    </Card>
  )
}
