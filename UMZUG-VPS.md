# FitCoach auf dem eigenen VPS (Coolify + PostgreSQL)

Ein Docker-Container liefert App **und** Schnittstelle (`/api`) aus. Daten liegen in PostgreSQL.

## 1. Datenbank
In Coolify (oder per `psql` auf der bestehenden Instanz):
```sql
create user fitcoach with password '…';
create database fitcoach owner fitcoach;
```
Tabellen legt der Server beim Start selbst an.

## 2. Anwendung in Coolify
- New Resource → GitHub-Repo `fitcoach`, Branch `vps` (nach dem Umzug `main`)
- Build Pack: **Dockerfile**, Port **3000**, Health Check `/api/health`
- Domain eintragen (HTTPS macht Coolify)

## 3. Umgebungsvariablen (nur in Coolify eintragen, nirgends sonst)
| Name | Wert |
|---|---|
| `DATABASE_URL` | `postgres://fitcoach:PASSWORT@HOST:5432/fitcoach` |
| `AUTH_SECRET` | Zufallswert, z. B. `openssl rand -hex 32` |
| `APP_EMAIL` | deine Login-E-Mail |
| `APP_PASSWORD` | dein Login-Passwort (mind. 10 Zeichen) |
| `PUBLIC_URL` | `https://deine-domain` (ohne `/` am Ende) |
| `STRAVA_CLIENT_ID` | `303081` |
| `STRAVA_CLIENT_SECRET` | aus strava.com/settings/api |
| `INTERVALS_API_KEY` | aus Intervals.icu → Settings → Developer |
| `INTERVALS_ATHLETE_ID` | deine Athleten-ID |
| `ANTHROPIC_API_KEY` | aus der Claude Console |

Alle Geräte abmelden: `AUTH_SECRET` ändern und neu deployen.

## 4. Strava
strava.com/settings/api → **Authorization Callback Domain** = deine neue Domain (ohne https://).

## 5. Daten umziehen
1. Alte App (GitHub Pages): Einstellungen → Daten → **Sicherung exportieren**
2. Neue App öffnen, unter Synchronisation anmelden
3. Einstellungen → Daten → **Sicherung importieren** → wird automatisch auf den Server hochgeladen
4. Strava einmal neu **verbinden** (die Strava-Zugangsdaten liegen nur auf dem Server)
5. Kalender-Abo: neuen Link aus den Einstellungen in Outlook/iPhone abonnieren, alten entfernen
6. Auf iPhone/iPad die neue Adresse zum Home-Bildschirm hinzufügen und dort anmelden

## 6. Abschluss
Wenn alles läuft: Branch `vps` in `main` mergen (Coolify auf `main` umstellen), GitHub Pages abschalten, Supabase-Projekt pausieren/löschen.

## Entwicklung lokal
```bash
cd server && npm install && DATABASE_URL=… AUTH_SECRET=… APP_EMAIL=… APP_PASSWORD=… npm start   # Node ≥ 23.6
npm run dev   # Vite leitet /api an localhost:3000 weiter
```
