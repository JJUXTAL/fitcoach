// Intervall-/Tabata-Timer: Ablauf berechnen, Signalton und Vibration

export interface TimerConfig {
  work: number // Sekunden Aktivität
  rest: number // Sekunden Pause
  rounds: number
  prep: number // Vorlauf in Sekunden (0 = keiner)
  restFirst: boolean // Runde beginnt mit Pause
  sound: boolean
  vibrate: boolean
}

export const DEFAULT_TIMER: TimerConfig = { work: 30, rest: 30, rounds: 9, prep: 5, restFirst: false, sound: true, vibrate: true }

export const TIMER_PRESETS: { label: string; cfg: Partial<TimerConfig> }[] = [
  { label: 'Tabata 20/10 × 8', cfg: { work: 20, rest: 10, rounds: 8 } },
  { label: '30/30 × 9', cfg: { work: 30, rest: 30, rounds: 9 } },
  { label: '40/20 × 8', cfg: { work: 40, rest: 20, rounds: 8 } },
  { label: '45/15 × 6', cfg: { work: 45, rest: 15, rounds: 6 } },
  { label: 'Satzpause 90 s', cfg: { work: 90, rest: 0, rounds: 1, prep: 0, restFirst: false } },
]

export type PhaseKind = 'prep' | 'work' | 'rest'
export interface Phase {
  kind: PhaseKind
  dur: number
  round: number // 1-basiert, 0 beim Vorlauf
}

export function buildPhases(c: TimerConfig): Phase[] {
  const out: Phase[] = []
  if (c.prep > 0) out.push({ kind: 'prep', dur: c.prep, round: 0 })
  for (let r = 1; r <= c.rounds; r++) {
    const pair: Phase[] = [
      { kind: 'work', dur: c.work, round: r },
      { kind: 'rest', dur: c.rest, round: r },
    ]
    if (c.restFirst) pair.reverse()
    out.push(...pair.filter((p) => p.dur > 0))
  }
  // Pause nach der letzten Aktivität ist überflüssig
  while (out.length && out[out.length - 1].kind === 'rest') out.pop()
  return out
}

export const totalDuration = (ph: Phase[]) => ph.reduce((s, p) => s + p.dur, 0)

/** Phase zum Zeitpunkt t (Sekunden seit Start) */
export function phaseAt(ph: Phase[], t: number): { index: number; remaining: number } | null {
  let acc = 0
  for (let i = 0; i < ph.length; i++) {
    acc += ph[i].dur
    if (t < acc) return { index: i, remaining: acc - t }
  }
  return null // fertig
}

export const fmtClock = (s: number) => {
  const v = Math.max(0, Math.ceil(s))
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`
}

/* ---------------- Ton ---------------- */

let ctx: AudioContext | null = null

/** Muss in einer Nutzeraktion (Start-Button) aufgerufen werden – sonst bleibt iOS stumm */
export function unlockAudio() {
  try {
    // Safari 16.4+: kurze Töne, andere Musik wird nur kurz leiser statt gestoppt
    const nav = navigator as Navigator & { audioSession?: { type: string } }
    if (nav.audioSession) nav.audioSession.type = 'transient'
    if (!ctx) ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    if (ctx.state === 'suspended') ctx.resume()
    tone(0, 0.001, 440, 0) // stummer Ton schaltet die Ausgabe frei
  } catch {
    /* ohne Ton weiter */
  }
}

function tone(at: number, dur: number, freq: number, vol = 0.35) {
  if (!ctx) return
  const t0 = ctx.currentTime + at
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = 'sine'
  o.frequency.value = freq
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0001), t0 + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  o.connect(g).connect(ctx.destination)
  o.start(t0)
  o.stop(t0 + dur + 0.02)
}

/* ---------------- Vibration ---------------- */

let hapticLabel: HTMLLabelElement | null = null

/** iPhone kennt navigator.vibrate nicht. Ab iOS 18 löst das Umschalten eines
 *  Schalter-Eingabefelds ein kurzes haptisches Feedback aus – nicht garantiert. */
function iosHaptic() {
  try {
    if (!hapticLabel) {
      hapticLabel = document.createElement('label')
      hapticLabel.style.display = 'none'
      const input = document.createElement('input')
      input.type = 'checkbox'
      input.setAttribute('switch', '')
      hapticLabel.appendChild(input)
      document.body.appendChild(hapticLabel)
    }
    hapticLabel.click()
  } catch {
    /* nichts */
  }
}

export const canVibrate = () => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'

function vibrate(pattern: number[]) {
  if (canVibrate()) {
    navigator.vibrate(pattern)
    return
  }
  // iOS: pro „Puls“ ein Haptik-Tick
  pattern.forEach((_, i) => {
    if (i % 2 === 0) setTimeout(iosHaptic, pattern.slice(0, i).reduce((a, b) => a + b, 0))
  })
}

/* ---------------- Signale ---------------- */

export type Signal = 'tick' | 'work' | 'rest' | 'end'

export function signal(kind: Signal, c: Pick<TimerConfig, 'sound' | 'vibrate'>) {
  if (c.sound) {
    if (kind === 'tick') tone(0, 0.12, 660, 0.25)
    if (kind === 'work') tone(0, 0.45, 990)
    if (kind === 'rest') tone(0, 0.45, 520)
    if (kind === 'end') {
      tone(0, 0.25, 880)
      tone(0.3, 0.25, 880)
      tone(0.6, 0.7, 1180)
    }
  }
  if (c.vibrate) {
    if (kind === 'work' || kind === 'rest') vibrate([350])
    if (kind === 'end') vibrate([400, 150, 400, 150, 600])
  }
}
