# FitCoach – Hinweise für Claude

Persönliche Fitness-PWA für iPhone und iPad (eine Person, privat). Der Nutzer ist kein Entwickler:
Erklärungen auf Deutsch, einfach und ohne Fachjargon; Rückfragen nur, wenn wirklich nötig.

## Technik

- React 19 + TypeScript, Vite, Tailwind CSS 4, PWA (`vite-plugin-pwa`), Routing per `HashRouter`
- Lokale Datenbank: IndexedDB über Dexie (`src/db.ts`) – die App funktioniert offline
- Synchronisation iPhone ↔ iPad: Supabase, Tabelle `records` (`src/lib/sync.ts`, `supabase/setup.sql`)
- Diagramme: Recharts · Icons: lucide-react
- Server-Logik: eine Supabase Edge Function `supabase/functions/strava/index.ts`
  (Strava, Intervals.icu, Kalender-Abo, KI-Chat mit Claude)

## Aufbau

- `src/pages/` – Seiten (Übersicht, Analytics/Daten, Trainer, Checklisten, Einstellungen)
- `src/components/` – Bausteine; gemeinsame UI-Elemente in `components/ui.tsx` (Page, Card, Button, Sheet, Toggle …)
- `src/lib/` – Logik (Sync, Strava, Intervals, Planer, Chat, Import/Export)
- `src/config.ts` – Supabase-URL, Publishable Key, Strava-Client-ID (alles öffentlich, keine Geheimnisse)

## Regeln

- **Oberfläche komplett auf Deutsch**, Stil wie iOS-Systemapps; vorhandene Bausteine aus `ui.tsx` nutzen.
- **Version erhöhen** bei jeder Änderung für den Nutzer: Anzeige unten in `src/pages/Settings.tsx`
  („FitCoach · Version x.y.z“). Commit-Nachricht auf Deutsch, Version in Klammern am Ende,
  z. B. `Checklisten: Zähler je Übung (v0.9.3)`.
- **Neue Dexie-Tabelle**: neue `db.version(n)` anlegen (alte Versionen nie ändern) und den Namen in `TABLES`
  eintragen, sonst wird sie nicht synchronisiert und nicht gesichert.
- Löschen immer über Schlüssel (`bulkDelete`), nicht `clear()` – sonst bekommt die Synchronisation es nicht mit.
- **Edge Function** wird nicht automatisch veröffentlicht: Nach Änderungen an `supabase/functions/strava/index.ts`
  dem Nutzer sagen, dass er den Code im Supabase-Dashboard in die Funktion `bright-responder` einfügen muss.
  Neue SQL-Dateien muss er im SQL Editor ausführen.
- Geheimnisse (API-Schlüssel, Client Secrets) nur als Supabase-Secrets, nie im Code.
- Keine echten persönlichen Daten (Exporte, Sicherungen, CSV-Dateien) ins Repo legen.
- iOS-Besonderheiten beachten: Eingabefelder mindestens 16 px (sonst Zoom), Safe-Area-Abstände,
  nur `<main>` scrollt (siehe `index.css`, `lib/viewport.ts`).

## Prüfen und veröffentlichen

```bash
npm install
npm run build   # TypeScript-Prüfung + Build – muss fehlerfrei durchlaufen
npm run lint
```

Jeder Push auf `main` veröffentlicht die App automatisch über GitHub Actions auf GitHub Pages
(`.github/workflows/deploy.yml`).
