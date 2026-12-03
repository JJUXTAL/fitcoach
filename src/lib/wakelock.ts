import { useEffect, useState } from 'react'

/**
 * Hält den Bildschirm wach, solange `active` true ist und die Seite sichtbar ist.
 * iOS/Safari gibt den Wake Lock beim Wechsel in den Hintergrund frei,
 * deshalb wird er beim Zurückkehren neu angefordert.
 */
export function useWakeLock(active: boolean): { supported: boolean; locked: boolean } {
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator
  const [locked, setLocked] = useState(false)

  useEffect(() => {
    if (!supported || !active) return
    let sentinel: WakeLockSentinel | null = null
    let cancelled = false

    const request = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        sentinel = await navigator.wakeLock.request('screen')
        if (cancelled) {
          await sentinel.release()
          return
        }
        setLocked(true)
        sentinel.addEventListener('release', () => setLocked(false))
      } catch {
        setLocked(false)
      }
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible' && (!sentinel || sentinel.released)) request()
    }

    request()
    document.addEventListener('visibilitychange', onVisible)
    // Manche Browser verlangen eine Nutzerinteraktion vor dem ersten Wake Lock
    document.addEventListener('pointerdown', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      document.removeEventListener('pointerdown', onVisible)
      sentinel?.release().catch(() => {})
      setLocked(false)
    }
  }, [active, supported])

  return { supported, locked }
}
