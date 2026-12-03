# FitCoach

Persönliche Fitness-Web-App (PWA) für iPhone und iPad: Dashboard, Trainings- und Körperdaten,
Trainer mit Zielen und Zonen sowie sortierbare Checklisten fürs Training.

## Stand: Phase 1

- Tabs: Übersicht · Daten · Trainer · Checklisten · Einstellungen
- Gewicht und Körperfett mit Historie, Verlauf als Diagramm, BMI
- Checklisten: anlegen, Übungen mit Info, Reihenfolge per Drag & Drop, abhaken,
  „Abschließen & speichern“ mit Start-/Endzeit und Zusammenfassung, Verlauf
- Ziele (mit oder ohne Wettkampfdatum), Leistungs- und Pulszonen
- Einstellungen: Profil, Leistungswerte, Trainingstage und Sportarten, Bildschirm wach halten,
  Hell/Dunkel/Automatisch, Akzentfarbe, Sicherung exportieren/importieren
- Daten werden lokal im Browser gespeichert (IndexedDB)

## Fahrplan

1. ✅ Grundgerüst, Einstellungen, Checklisten, Gewicht
2. Synchronisation iPhone ↔ iPad (Login + Cloud-Datenbank)
3. Strava-Import (automatisch)
4. Trainingsplan mit Vorschlägen und Kalender-Abo
5. Optional: KI-Chat mit dem Trainer

## Auf dem iPhone installieren

Seite in **Safari** öffnen → Teilen-Symbol → **„Zum Home-Bildschirm“**.
Danach startet FitCoach wie eine normale App im Vollbild.

## Entwicklung

```bash
npm install
npm run dev      # lokaler Entwicklungsserver
npm run build    # Produktions-Build nach dist/
```

Bei jedem Push auf `main` wird die App automatisch über GitHub Actions auf GitHub Pages veröffentlicht.
