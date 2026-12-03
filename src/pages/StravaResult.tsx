import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CheckCircle2, AlertTriangle } from 'lucide-react'
import { importStrava, refreshStravaStatus } from '../lib/strava'
import { useSyncStatus } from '../lib/sync'
import { Button, Card, Page } from '../components/ui'

/** Ziel der Weiterleitung nach der Strava-Anmeldung */
export default function StravaResult() {
  const [params] = useSearchParams()
  const nav = useNavigate()
  const sync = useSyncStatus()
  const ok = params.get('ok') === '1'
  const title = params.get('title') ?? (ok ? 'Strava verbunden' : 'Strava nicht verbunden')
  const text = params.get('text') ?? ''

  // Läuft die Seite in der angemeldeten App, gleich Status holen und importieren
  useEffect(() => {
    if (ok && sync.session) {
      refreshStravaStatus()
        .then(async (s) => {
          if (s.connected) await importStrava(true)
        })
        .catch(() => {})
    }
  }, [ok, sync.session])

  return (
    <Page title="Strava">
      <Card className="flex flex-col items-center gap-3 px-6 py-10 text-center">
        {ok ? <CheckCircle2 size={56} className="text-[#34c759]" /> : <AlertTriangle size={56} className="text-[#ff9f0a]" />}
        <h2 className="text-xl font-bold">{title}</h2>
        <p className="max-w-sm text-ink2">{text}</p>
        {ok && !sync.session && (
          <p className="max-w-sm text-sm text-ink3">
            Diese Seite wurde in einem separaten Browserfenster geöffnet. Schließe es und öffne FitCoach über das Symbol auf dem Home-Bildschirm.
          </p>
        )}
        <Button className="mt-2" onClick={() => nav('/einstellungen', { replace: true })}>
          Zu den Einstellungen
        </Button>
      </Card>
    </Page>
  )
}
