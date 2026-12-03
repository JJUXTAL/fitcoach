import type { Equipment } from './athlete'

export interface Exercise {
  id: string
  name: string
  group: 'Beine' | 'Hüfte & Gesäß' | 'Oberkörper Zug' | 'Oberkörper Druck' | 'Rumpf & Stabi' | 'Athletik' | 'Balance' | 'Mobilität' | 'Ausdauer'
  equipment: Equipment[] // alle nötig; leer = ohne Gerät
  why: string // Nutzen fürs Radfahren / Laufen
  how: string[] // Ausführung
  tips: string[] // Tipps / typische Fehler
  alt?: string // Ersatzübung, falls Gerät fehlt
}

/** Übungsbibliothek für Athletik und Stabilität – ausgelegt auf Einsteiger. */
export const EXERCISES: Exercise[] = [
  // Beine
  {
    id: 'goblet-squat', name: 'Goblet Squat', group: 'Beine', equipment: ['kurzhanteln'],
    why: 'Kräftigt Oberschenkel und Gesäß in voller Beugung – Grundlage für Kraft am Berg.',
    how: ['Kurzhantel senkrecht vor der Brust halten, Füße etwas mehr als hüftbreit, Zehen leicht nach außen.', 'Hüfte nach hinten-unten setzen, bis die Oberschenkel etwa waagrecht sind.', 'Über die ganze Fußsohle kraftvoll nach oben drücken.'],
    tips: ['Knie zeigen in Richtung Fußspitzen, nicht nach innen.', 'Oberkörper aufrecht, Brust raus.', 'Fersen bleiben am Boden.'],
    alt: 'kniebeuge-kg',
  },
  {
    id: 'kniebeuge-kg', name: 'Kniebeuge (Körpergewicht)', group: 'Beine', equipment: [],
    why: 'Technikschulung und Kraftausdauer ohne Gerät.',
    how: ['Hüftbreiter Stand, Arme nach vorne.', 'Kontrolliert tief gehen, Gewicht auf der ganzen Sohle.', 'Zügig aufrichten.'],
    tips: ['Rücken neutral halten.', 'Tempo: 3 Sekunden runter, 1 Sekunde hoch.'],
  },
  {
    id: 'beinpresse', name: 'Beinpresse', group: 'Beine', equipment: ['beinpresse'],
    why: 'Sichere Maximalkraft für die Oberschenkel – ideal für Einsteiger.',
    how: ['Füße hüftbreit mittig auf die Platte, Rücken fest an der Lehne.', 'Kontrolliert beugen, bis die Knie etwa 90° haben.', 'Drücken, ohne die Knie ganz durchzustrecken.'],
    tips: ['Gesäß bleibt auf dem Polster.', 'Knie nicht einknicken lassen.'],
    alt: 'goblet-squat',
  },
  {
    id: 'step-up', name: 'Step-up auf die Box', group: 'Beine', equipment: ['box', 'kurzhanteln'],
    why: 'Einbeinige Kraft wie beim Pedaltritt, trainiert Hüftstabilität.',
    how: ['Kurzhanteln seitlich halten, einen Fuß komplett auf die Box (Kniehöhe oder etwas niedriger).', 'Über das vordere Bein hochdrücken, hinteres Bein nur mitnehmen.', 'Langsam wieder absenken.'],
    tips: ['Knie über dem Fuß halten.', 'Nicht vom unteren Bein abstoßen.'],
    alt: 'ausfallschritt-rueck',
  },
  {
    id: 'ausfallschritt-rueck', name: 'Ausfallschritt rückwärts', group: 'Beine', equipment: [],
    why: 'Einbeinige Kraft und Stabilität, kniefreundlicher als vorwärts.',
    how: ['Aufrecht stehen, einen großen Schritt nach hinten.', 'Hinteres Knie Richtung Boden senken.', 'Über die vordere Ferse zurück in den Stand.'],
    tips: ['Oberkörper aufrecht.', 'Später mit Kurzhanteln steigern.'],
  },
  {
    id: 'beinbeuger', name: 'Beinbeuger (Maschine)', group: 'Beine', equipment: ['beinmaschinen'],
    why: 'Stärkt die Oberschenkel-Rückseite – Ausgleich zur Vorderseite beim Radfahren.',
    how: ['Maschine so einstellen, dass das Knie auf Höhe des Drehpunkts liegt.', 'Fersen kontrolliert zum Gesäß ziehen.', 'Langsam zurück.'],
    tips: ['Hüfte bleibt am Polster.', 'Zurück langsamer als hin (3 Sekunden).'],
    alt: 'glute-bridge',
  },
  // Hüfte & Gesäß
  {
    id: 'rdl-kh', name: 'Rumänisches Kreuzheben (Kurzhanteln)', group: 'Hüfte & Gesäß', equipment: ['kurzhanteln'],
    why: 'Kräftigt Gesäß und Beinrückseite, schützt den unteren Rücken auf langen Touren.',
    how: ['Hüftbreit stehen, Kurzhanteln vor den Oberschenkeln, Knie leicht gebeugt.', 'Hüfte weit nach hinten schieben, Hanteln dicht an den Beinen nach unten führen.', 'Wenn die Dehnung hinten spürbar ist, Hüfte nach vorne schieben und aufrichten.'],
    tips: ['Rücken bleibt gerade, kein Rundrücken.', 'Bewegung kommt aus der Hüfte, nicht aus den Knien.'],
    alt: 'glute-bridge',
  },
  {
    id: 'glute-bridge', name: 'Glute Bridge', group: 'Hüfte & Gesäß', equipment: ['matte'],
    why: 'Aktiviert das Gesäß, das beim Radfahren oft zu wenig arbeitet.',
    how: ['Rückenlage, Füße hüftbreit aufgestellt.', 'Becken anheben, bis Knie, Hüfte und Schultern eine Linie bilden.', '2 Sekunden halten, langsam absenken.'],
    tips: ['Gesäß bewusst anspannen, nicht ins Hohlkreuz drücken.', 'Steigerung: einbeinig.'],
  },
  {
    id: 'kb-swing', name: 'Kettlebell Swing', group: 'Athletik', equipment: ['kettlebell'],
    why: 'Explosive Hüftstreckung, Kraftausdauer und Herz-Kreislauf in einem.',
    how: ['Etwas mehr als hüftbreit stehen, Kettlebell vor dir am Boden.', 'Glocke zwischen den Beinen nach hinten schwingen (Hüfte nach hinten, Rücken gerade).', 'Hüfte explosiv nach vorne strecken, die Glocke schwingt bis Brusthöhe.'],
    tips: ['Kraft kommt aus der Hüfte, nicht aus den Armen.', 'Mit leichtem Gewicht (8–12 kg) Technik lernen.'],
    alt: 'glute-bridge',
  },
  {
    id: 'einbein-kreuzheben', name: 'Einbeiniges Kreuzheben', group: 'Balance', equipment: ['kettlebell'],
    why: 'Balance, Fußgelenk- und Hüftstabilität – wichtig fürs Laufen und Gelände.',
    how: ['Kettlebell in der Hand gegenüber dem Standbein.', 'Oberkörper nach vorne neigen, freies Bein streckt nach hinten.', 'Bis der Rücken fast waagrecht ist, dann aufrichten.'],
    tips: ['Hüfte bleibt parallel zum Boden.', 'Anfangs ohne Gewicht oder mit Hand an der Wand.'],
  },
  // Oberkörper Zug
  {
    id: 'rudern-kabel', name: 'Rudern am Kabelzug (sitzend)', group: 'Oberkörper Zug', equipment: ['kabelzug'],
    why: 'Stärkt den oberen Rücken für eine stabile Haltung auf dem Rad.',
    how: ['Aufrecht sitzen, Griff mit gestreckten Armen.', 'Ellbogen eng am Körper nach hinten ziehen, Schulterblätter zusammen.', 'Kontrolliert zurück.'],
    tips: ['Nicht mit dem Oberkörper schwingen.', 'Schultern weg von den Ohren.'],
    alt: 'trx-rudern',
  },
  {
    id: 'trx-rudern', name: 'TRX-Rudern', group: 'Oberkörper Zug', equipment: ['trx'],
    why: 'Rückenkraft plus Rumpfspannung.',
    how: ['Griffe fassen, Körper schräg nach hinten lehnen, gestreckt wie ein Brett.', 'Brust zu den Griffen ziehen.', 'Langsam zurück.'],
    tips: ['Je steiler der Körper, desto leichter.', 'Becken nicht hängen lassen.'],
  },
  {
    id: 'latzug-kabel', name: 'Latzug am Kabel', group: 'Oberkörper Zug', equipment: ['kabelzug'],
    why: 'Breiter Rücken, Vorbereitung auf Klimmzüge.',
    how: ['Stange schulterbreit greifen.', 'Zur oberen Brust ziehen, Ellbogen nach unten-hinten.', 'Kontrolliert nach oben.'],
    tips: ['Nicht nach hinten lehnen.', 'Nicht in den Nacken ziehen.'],
    alt: 'klimmzug-negativ',
  },
  {
    id: 'klimmzug-negativ', name: 'Negativ-Klimmzug', group: 'Oberkörper Zug', equipment: ['klimmzug', 'box'],
    why: 'Aufbau zum ersten Klimmzug.',
    how: ['Von der Box in die obere Klimmzugposition springen.', 'In 3–5 Sekunden kontrolliert absenken.', 'Zurück auf die Box steigen.'],
    tips: ['Schultern aktiv, nicht passiv hängen.'],
  },
  {
    id: 'face-pull', name: 'Face Pull', group: 'Oberkörper Zug', equipment: ['kabelzug'],
    why: 'Gegen runde Schultern durch die Haltung auf dem Rad.',
    how: ['Seil auf Augenhöhe am Kabelzug.', 'Zum Gesicht ziehen, Hände auseinander, Ellbogen hoch.', 'Kurz halten, zurück.'],
    tips: ['Leichtes Gewicht, saubere Ausführung.'],
  },
  // Oberkörper Druck
  {
    id: 'bankdruecken-kh', name: 'Kurzhantel-Bankdrücken', group: 'Oberkörper Druck', equipment: ['kurzhanteln'],
    why: 'Ausgleich für die Brust- und Armmuskulatur.',
    how: ['Auf der Bank liegen, Kurzhanteln über der Brust.', 'Bis auf Brusthöhe absenken, Ellbogen ca. 45° vom Körper.', 'Nach oben drücken.'],
    tips: ['Schulterblätter zusammen und auf die Bank drücken.', 'Füße fest am Boden.'],
    alt: 'liegestuetz',
  },
  {
    id: 'liegestuetz', name: 'Liegestütz', group: 'Oberkörper Druck', equipment: [],
    why: 'Druckkraft plus Rumpfspannung.',
    how: ['Hände etwas breiter als schulterbreit, Körper gestreckt.', 'Brust Richtung Boden senken.', 'Hochdrücken.'],
    tips: ['Einsteiger: Hände erhöht (Bank, Box).', 'Becken nicht durchhängen lassen.'],
  },
  {
    id: 'schulterdruecken-kh', name: 'Schulterdrücken (Kurzhanteln, sitzend)', group: 'Oberkörper Druck', equipment: ['kurzhanteln'],
    why: 'Schulterkraft für Stabilität im Gelände (MTB).',
    how: ['Aufrecht sitzen, Hanteln auf Schulterhöhe.', 'Senkrecht nach oben drücken.', 'Kontrolliert zurück.'],
    tips: ['Kein Hohlkreuz, Rumpf anspannen.'],
  },
  // Rumpf & Stabi
  {
    id: 'plank', name: 'Unterarmstütz (Plank)', group: 'Rumpf & Stabi', equipment: ['matte'],
    why: 'Rumpfstabilität für ruhiges Sitzen und Kraftübertragung.',
    how: ['Unterarme unter den Schultern, Körper gestreckt.', 'Bauch und Gesäß anspannen.', 'Position halten, ruhig weiteratmen.'],
    tips: ['Kopf in Verlängerung der Wirbelsäule.', 'Lieber kürzer und sauber als lang mit Hohlkreuz.'],
  },
  {
    id: 'seitstuetz', name: 'Seitstütz', group: 'Rumpf & Stabi', equipment: ['matte'],
    why: 'Seitliche Rumpfmuskeln und Hüftstabilität.',
    how: ['Seitlich auf den Unterarm stützen, Beine gestreckt.', 'Becken anheben, Körper in einer Linie.', 'Halten, Seite wechseln.'],
    tips: ['Einsteiger: unteres Knie am Boden.'],
  },
  {
    id: 'dead-bug', name: 'Dead Bug', group: 'Rumpf & Stabi', equipment: ['matte'],
    why: 'Tiefe Bauchmuskeln, schützt den unteren Rücken.',
    how: ['Rückenlage, Arme senkrecht nach oben, Knie und Hüfte 90°.', 'Gegengleich einen Arm und ein Bein strecken.', 'Zurück und Seite wechseln.'],
    tips: ['Lendenwirbelsäule bleibt am Boden.', 'Langsam, mit Ausatmen strecken.'],
  },
  {
    id: 'bird-dog', name: 'Bird Dog', group: 'Rumpf & Stabi', equipment: ['matte'],
    why: 'Rückenstrecker und Koordination.',
    how: ['Vierfüßlerstand.', 'Gegengleich Arm und Bein waagrecht strecken.', '2 Sekunden halten, wechseln.'],
    tips: ['Becken bleibt waagrecht, nicht kippen.'],
  },
  {
    id: 'pallof-press', name: 'Pallof Press', group: 'Rumpf & Stabi', equipment: ['kabelzug'],
    why: 'Anti-Rotation: Rumpf hält gegen Zug – wie beim Wiegetritt.',
    how: ['Seitlich zum Kabelzug stehen, Griff vor der Brust.', 'Arme gerade nach vorne drücken, ohne sich zu verdrehen.', '2 Sekunden halten, zurück.'],
    tips: ['Hüfte und Schultern bleiben frontal.'],
    alt: 'seitstuetz',
  },
  {
    id: 'farmers-walk', name: "Farmer's Walk", group: 'Rumpf & Stabi', equipment: ['kurzhanteln'],
    why: 'Griffkraft, Rumpf und Haltung unter Last.',
    how: ['Schwere Kurzhanteln seitlich halten.', 'Aufrecht mit kurzen Schritten gehen.'],
    tips: ['Schultern nach hinten-unten.', 'Nicht zur Seite neigen.'],
  },
  {
    id: 'copenhagen', name: 'Copenhagen Plank (leicht)', group: 'Rumpf & Stabi', equipment: ['box', 'matte'],
    why: 'Adduktoren und Leiste – beugt Zerrungen beim Laufen vor.',
    how: ['Seitstütz, oberes Knie auf der Bank/Box.', 'Becken anheben und halten.'],
    tips: ['Einsteigervariante mit Knie auflegen, nicht dem Fuß.'],
  },
  // Athletik & Balance
  {
    id: 'box-step-down', name: 'Step-down von der Box', group: 'Balance', equipment: ['box'],
    why: 'Exzentrische Kniekontrolle – wichtig beim Bergablaufen.',
    how: ['Auf niedriger Box stehen.', 'Ein Bein langsam nach vorne/unten absenken, bis die Ferse den Boden tippt.', 'Über das Standbein wieder hoch.'],
    tips: ['Knie des Standbeins bleibt über dem Fuß.'],
  },
  {
    id: 'medball-slam', name: 'Medizinball-Slam', group: 'Athletik', equipment: ['medizinball'],
    why: 'Explosivität und Ganzkörperspannung.',
    how: ['Ball über den Kopf heben, auf die Zehenspitzen.', 'Mit ganzem Körper kraftvoll auf den Boden werfen.', 'Auffangen und wiederholen.'],
    tips: ['Ball nicht zu schwer (4–6 kg).', 'Rücken gerade beim Aufheben.'],
  },
  {
    id: 'bosu-einbein', name: 'Einbeinstand auf dem Balance-Pad', group: 'Balance', equipment: ['balance'],
    why: 'Fußgelenk- und Kniestabilität.',
    how: ['Auf einem Bein auf das Pad stellen, Knie leicht gebeugt.', 'Halten; Steigerung: Augen schließen oder Ball werfen.'],
    tips: ['Hüfte gerade halten.'],
  },
  {
    id: 'rudern-intervall', name: 'Rudergerät', group: 'Ausdauer', equipment: ['rudergeraet'],
    why: 'Ganzkörper-Ausdauer, Aufwärmen oder Finisher.',
    how: ['Beine – Rumpf – Arme ziehen, zurück in umgekehrter Reihenfolge.', 'Gleichmäßiger Rhythmus.'],
    tips: ['Kraft kommt zu 60 % aus den Beinen.'],
  },
  // Mobilität
  {
    id: 'hueftbeuger', name: 'Hüftbeuger-Dehnung', group: 'Mobilität', equipment: ['matte'],
    why: 'Löst die durch Sitzen und Radfahren verkürzten Hüftbeuger.',
    how: ['Halber Kniestand, hinteres Knie auf der Matte.', 'Becken nach vorne schieben, Gesäß anspannen.', 'Halten, Seite wechseln.'],
    tips: ['Kein Hohlkreuz.'],
  },
  {
    id: 'brustwirbel-rotation', name: 'Brustwirbel-Rotation', group: 'Mobilität', equipment: ['matte'],
    why: 'Beweglichkeit im oberen Rücken für die Haltung auf dem Rad.',
    how: ['Seitlage, Knie 90° gebeugt, Arme nach vorne gestreckt.', 'Oberen Arm in einem Bogen nach hinten öffnen, Blick folgt.', 'Zurück, Seite wechseln.'],
    tips: ['Knie bleiben aufeinander.'],
  },
  {
    id: '90-90', name: '90/90-Hüftmobilität', group: 'Mobilität', equipment: ['matte'],
    why: 'Innen- und Außenrotation der Hüfte.',
    how: ['Sitzen, beide Beine 90° gebeugt (eines vorne, eines seitlich).', 'Aufrecht aufrichten, Knie von Seite zu Seite drehen.'],
    tips: ['Hände hinter dem Körper abstützen, wenn nötig.'],
  },
]

export const exerciseById = (id: string) => EXERCISES.find((e) => e.id === id)

/** Übung oder Ersatz, falls ein Gerät fehlt */
export function resolveExercise(id: string, available: Equipment[]): Exercise | undefined {
  let e = exerciseById(id)
  const seen = new Set<string>()
  while (e && e.equipment.some((q) => !available.includes(q)) && e.alt && !seen.has(e.id)) {
    seen.add(e.id)
    e = exerciseById(e.alt)
  }
  return e
}

const norm = (t: string) => t.toLowerCase().replace(/[^a-zäöüß0-9]/g, '')

/** Übung zu einem Checklisten-Eintrag: per Id, sonst über den Namen */
export function exerciseFor(item: { exerciseId?: string; title: string }): Exercise | undefined {
  if (item.exerciseId) {
    const e = exerciseById(item.exerciseId)
    if (e) return e
  }
  const n = norm(item.title)
  return n.length >= 4 ? EXERCISES.find((e) => norm(e.name) === n) : undefined
}

export const youtubeLink = (e: Exercise) => `https://www.youtube.com/results?search_query=${encodeURIComponent(e.name + ' Übung richtige Ausführung')}`
