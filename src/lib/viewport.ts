import { useEffect } from 'react'

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

/** Messwerte für die Diagnose in den Einstellungen */
export function viewportInfo() {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;top:0;height:100dvh;padding-bottom:env(safe-area-inset-bottom);padding-top:env(safe-area-inset-top);visibility:hidden'
  document.body.appendChild(probe)
  const cs = getComputedStyle(probe)
  const info = {
    screen: `${screen.width}×${screen.height}`,
    window: `${window.innerWidth}×${window.innerHeight}`,
    dvh: Math.round(probe.getBoundingClientRect().height - parseFloat(cs.paddingBottom) - parseFloat(cs.paddingTop)),
    app: getComputedStyle(document.documentElement).getPropertyValue('--app-h').trim() || '–',
    safeTop: cs.paddingTop,
    safeBottom: cs.paddingBottom,
    standalone: isStandalone(),
  }
  probe.remove()
  return info
}

/**
 * Höhe des App-Rahmens. In der iOS-Home-Bildschirm-App ist das gemeldete Fenster
 * teils um die Statusleiste kürzer als der Bildschirm – dann gilt die Bildschirmhöhe.
 */
export function useAppHeight() {
  useEffect(() => {
    const set = () => {
      let h = window.innerHeight
      if (isStandalone()) {
        const portrait = window.matchMedia('(orientation: portrait)').matches
        const long = Math.max(screen.width, screen.height)
        const short = Math.min(screen.width, screen.height)
        const [sw, sh] = portrait ? [short, long] : [long, short]
        // nur bei Vollbild (nicht in iPad-Split-View)
        if (Math.abs(window.innerWidth - sw) <= 2 && sh > h) h = sh
      }
      document.documentElement.style.setProperty('--app-h', `${h}px`)
    }
    set()
    const later = () => setTimeout(set, 300) // iOS meldet nach dem Drehen verzögert
    window.addEventListener('resize', set)
    window.addEventListener('orientationchange', later)
    document.addEventListener('visibilitychange', set)
    return () => {
      window.removeEventListener('resize', set)
      window.removeEventListener('orientationchange', later)
      document.removeEventListener('visibilitychange', set)
    }
  }, [])
}
