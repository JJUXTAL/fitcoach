export interface Zone {
  name: string
  label: string
  from: number
  to: number | null
}

/** Leistungszonen nach Coggan (in % der FTP) */
export function powerZones(ftp: number): Zone[] {
  const z = (name: string, label: string, a: number, b: number | null): Zone => ({
    name,
    label,
    from: Math.round(ftp * a),
    to: b == null ? null : Math.round(ftp * b) - 1,
  })
  return [
    z('Z1', 'Aktive Erholung', 0, 0.56),
    z('Z2', 'Grundlage', 0.56, 0.76),
    z('Z3', 'Tempo', 0.76, 0.91),
    z('Z4', 'Schwelle', 0.91, 1.06),
    z('Z5', 'VO2max', 1.06, 1.21),
    z('Z6', 'Anaerob', 1.21, 1.51),
    z('Z7', 'Neuromuskulär', 1.51, null),
  ]
}

/** Herzfrequenzzonen: Karvonen (mit Ruhepuls) oder % HFmax */
export function hrZones(maxHr: number, restHr?: number | null): Zone[] {
  const bounds = [0.5, 0.6, 0.7, 0.8, 0.9, 1.0]
  const labels = ['Regeneration', 'Grundlage', 'Aerob', 'Schwelle', 'Maximal']
  const calc = (p: number) =>
    Math.round(restHr ? restHr + (maxHr - restHr) * p : maxHr * p)
  return labels.map((label, i) => ({
    name: `Z${i + 1}`,
    label,
    from: calc(bounds[i]),
    to: i === labels.length - 1 ? maxHr : calc(bounds[i + 1]) - 1,
  }))
}

export function bmi(weightKg: number, heightCm: number): number {
  const m = heightCm / 100
  return weightKg / (m * m)
}

export function bmiLabel(b: number): string {
  if (b < 18.5) return 'Untergewicht'
  if (b < 25) return 'Normalgewicht'
  if (b < 30) return 'Übergewicht'
  return 'Adipositas'
}
