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
    short: document.documentElement.classList.contains('ios-short'),
    safeTop: cs.paddingTop,
    safeBottom: cs.paddingBottom,
    standalone: isStandalone(),
  }
  probe.remove()
  return info
}

/**
 * iOS-Fehler in der Home-Bildschirm-App (durchscheinende Statusleiste): Das Fenster ist um die
 * Statusleiste zu kurz und der Bereich darunter wird nicht gezeichnet. Dann liegt der
 * Home-Strich ohnehin außerhalb der App – der untere Sicherheitsabstand entfällt.
 */
export function useViewportFix() {
  useEffect(() => {
    const set = () => {
      const probe = document.createElement('div')
      probe.style.cssText = 'position:fixed;top:0;padding-top:env(safe-area-inset-top);visibility:hidden'
      document.body.appendChild(probe)
      const safeTop = parseFloat(getComputedStyle(probe).paddingTop) || 0
      probe.remove()
      const portrait = window.matchMedia('(orientation: portrait)').matches
      const long = Math.max(screen.width, screen.height)
      const short = portrait && isStandalone() && safeTop > 20 && long - window.innerHeight >= safeTop - 4
      document.documentElement.classList.toggle('ios-short', short)
    }
    set()
    const later = () => setTimeout(set, 300)
    window.addEventListener('resize', set)
    window.addEventListener('orientationchange', later)
    return () => {
      window.removeEventListener('resize', set)
      window.removeEventListener('orientationchange', later)
    }
  }, [])
}
