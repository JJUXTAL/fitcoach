import { useState } from 'react'
import { Cloud, CloudOff, RefreshCw, LogOut, AlertTriangle } from 'lucide-react'
import { signIn, signOut, syncNow, useSyncStatus, type SyncStatus } from '../lib/sync'
import { fmtDate, fmtTime } from '../lib/format'
import { Button, Input, SectionTitle, cx } from './ui'

export function syncLabel(s: SyncStatus): string {
  if (!s.configured) return 'nicht eingerichtet'
  if (!s.session) return 'nicht angemeldet'
  switch (s.state) {
    case 'läuft':
      return 'wird abgeglichen …'
    case 'offline':
      return 'offline – wird später abgeglichen'
    case 'fehler':
      return 'Fehler beim Abgleich'
    default:
      return s.lastSync ? `abgeglichen ${fmtDate(s.lastSync)}, ${fmtTime(s.lastSync)}` : 'verbunden'
  }
}

/** Kleines Wolken-Symbol mit Status, z. B. für die Übersicht */
export function SyncIndicator({ onClick }: { onClick?: () => void }) {
  const s = useSyncStatus()
  if (!s.configured || !s.session) return null
  const Icon = s.state === 'offline' ? CloudOff : s.state === 'fehler' ? AlertTriangle : s.state === 'läuft' ? RefreshCw : Cloud
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Synchronisation: ${syncLabel(s)}`}
      title={syncLabel(s)}
      className={cx(
        'inline-flex h-9 w-9 items-center justify-center rounded-full bg-card2',
        s.state === 'fehler' ? 'text-red-500' : s.state === 'offline' ? 'text-ink3' : 'text-accent',
      )}
    >
      <Icon size={18} className={s.state === 'läuft' ? 'animate-spin' : ''} />
    </button>
  )
}

export default function SyncSection() {
  const s = useSyncStatus()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  return (
    <>
      <SectionTitle>Synchronisation iPhone ↔ iPad</SectionTitle>
      <div className="overflow-hidden rounded-2xl bg-card">
        {!s.configured ? (
          <p className="px-4 py-3 text-sm text-ink2">
            Die Cloud-Datenbank ist noch nicht eingerichtet. Bis dahin liegen die Daten nur auf diesem Gerät.
          </p>
        ) : !s.session ? (
          <form
            className="space-y-3 p-4"
            onSubmit={async (e) => {
              e.preventDefault()
              setBusy(true)
              setError(null)
              try {
                await signIn(email.trim(), password)
                setPassword('')
              } catch (err) {
                setError((err as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          >
            <p className="text-sm text-ink2">Melde dich auf jedem Gerät mit demselben Konto an – deine Daten werden dann automatisch abgeglichen.</p>
            <Input type="email" autoComplete="username" placeholder="E-Mail" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Input
              type="password"
              autoComplete="current-password"
              placeholder="Passwort"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {error && <p className="text-sm text-red-500">{error}</p>}
            <Button type="submit" className="w-full" disabled={busy || !email || !password}>
              {busy ? 'Anmelden …' : 'Anmelden'}
            </Button>
          </form>
        ) : (
          <div className="divide-y divide-line">
            <div className="flex min-h-[52px] items-center gap-3 px-4 py-2.5">
              <SyncIndicator />
              <div className="min-w-0 flex-1">
                <div className="truncate">{s.session.user.email}</div>
                <div className={cx('text-xs', s.state === 'fehler' ? 'text-red-500' : 'text-ink3')}>
                  {syncLabel(s)}
                  {s.pending > 0 && s.state !== 'läuft' && ` · ${s.pending} ausstehend`}
                </div>
                {s.state === 'fehler' && s.error && <div className="text-xs text-ink3">{s.error}</div>}
              </div>
            </div>
            <button
              type="button"
              className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-accent active:bg-card2 disabled:opacity-40"
              disabled={s.state === 'läuft'}
              onClick={() => syncNow()}
            >
              <RefreshCw size={18} /> Jetzt abgleichen
            </button>
            <button
              type="button"
              className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-accent active:bg-card2"
              onClick={async () => {
                if (confirm('Abmelden? Die Daten bleiben auf diesem Gerät, werden aber nicht mehr abgeglichen.')) await signOut()
              }}
            >
              <LogOut size={18} /> Abmelden
            </button>
          </div>
        )}
      </div>
    </>
  )
}
