import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { CalendarPlus, Copy, RefreshCw } from 'lucide-react'
import { db } from '../db'
import { STRAVA_FUNCTION, SUPABASE_URL } from '../config'
import { useSyncStatus } from '../lib/sync'

const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => b.toString(16).padStart(2, '0')).join('')

/** Kalender-Abo-Link für Outlook, Apple Kalender & Co. */
export function CalendarSection() {
  const sync = useSyncStatus()
  const cal = useLiveQuery(async () => (await db.kv.get('calendar')) ?? null, [])
  const [copied, setCopied] = useState(false)
  if (cal === undefined) return null
  const token = (cal?.value as { token?: string } | undefined)?.token
  const url = token ? `${SUPABASE_URL}/functions/v1/${STRAVA_FUNCTION}?action=ics&token=${token}` : null
  const row = 'flex min-h-[48px] w-full items-center gap-3 px-4 text-left text-accent active:bg-card2'

  if (!sync.session) return <p className="px-4 py-3 text-[13px] text-ink3">Für das Kalender-Abo bitte unter „Synchronisation“ anmelden.</p>

  return (
    <div className="divide-y divide-line">
      {url ? (
        <>
          <div className="px-4 py-3">
            <p className="break-all font-mono text-[12px] text-ink2">{url}</p>
            <p className="mt-2 text-[13px] text-ink3">
              Outlook: Kalender → Kalender hinzufügen → „Aus dem Internet abonnieren“ → Link einfügen. Outlook aktualisiert abonnierte Kalender alle paar Stunden. iPhone: Einstellungen → Kalender → Accounts → Account hinzufügen → Andere → Kalenderabo.
            </p>
          </div>
          <button
            type="button"
            className={row}
            onClick={async () => {
              await navigator.clipboard.writeText(url)
              setCopied(true)
              setTimeout(() => setCopied(false), 2000)
            }}
          >
            <Copy size={18} /> {copied ? 'Kopiert' : 'Link kopieren'}
          </button>
          <button
            type="button"
            className={row}
            onClick={() => {
              if (confirm('Neuen Link erzeugen? Der alte Link funktioniert danach nicht mehr – das Abo in Outlook muss neu eingerichtet werden.')) db.kv.put({ key: 'calendar', value: { token: newToken() } })
            }}
          >
            <RefreshCw size={18} /> Neuen Link erzeugen
          </button>
        </>
      ) : (
        <button type="button" className={row} onClick={() => db.kv.put({ key: 'calendar', value: { token: newToken() } })}>
          <CalendarPlus size={18} /> Kalender-Link erzeugen
        </button>
      )}
    </div>
  )
}
