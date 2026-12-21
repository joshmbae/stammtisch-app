# Dashboard

Zeigt, wie es der App geht, welche Stammtische weg können und welches Feedback
offen ist. Läuft nur lokal, keine zusätzlichen Pakete.

```bash
npm run dashboard
```

Dann <http://localhost:4747> öffnen. Beim ersten Mal erklärt die Seite, wie der
Supabase-Schlüssel nach `dashboard/.env.local` kommt.

| Datei | Aufgabe |
|---|---|
| `auswertung.mjs` | Kennzahlen, Status und Löschregeln (Fristen oben in `FRIST`) |
| `auswertung.test.mjs` | Tests dazu: `npm run test:dashboard` |
| `server.mjs` | Holt die Daten, hält den Schlüssel, ändert den Feedback-Status |
| `index.html`, `seite.js` | Oberfläche |

## Was die Begriffe heißen

- **Aktiv:** mindestens 2 Profile und mindestens eine Aktion in 28 Tagen. 28 statt 7 Tage, weil viele Runden sich nur einmal im Monat treffen.
- **Lebenszeichen:** letzte Aktion, neues Profil, neues Gerät, Termin oder aufgefrischte Push-Anmeldung (nur iPhone). Wer nur liest und keine Push-Nachrichten hat, bleibt unsichtbar.
- **Löschen:** Testgruppe (Name enthält „test“) oder Gruppe ohne Profil nach 14 stillen Tagen, Gruppe mit einem Profil und ohne Termin nach 60.
- **Prüfen:** vermutlich doppelt angelegt oder mehrere Profile und 90 Tage still.
- Der Demo-Stammtisch für die App-Prüfung ist fest ausgenommen.

Das Dashboard löscht keine Stammtische. Schreiben kann es nur Status und
E-Mail-Adresse eines Feedbacks.

## Vom Feedback zum Feature

Im Dashboard einplanen, dann in Claude Code `/feedback-loop`. Ablauf und Regeln:
`.claude/skills/feedback-loop/SKILL.md`.
