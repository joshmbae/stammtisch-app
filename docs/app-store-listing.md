# App Store Connect — Einreichung DeinStammtisch v1.11.0

Alles, was in App Store Connect einzutragen ist, in der Reihenfolge der Oberfläche.
Zeichenlimits sind geprüft. Die App-ID `6789122309` (ascAppId in `eas.json`) existiert bereits.

## 0. Vorab erledigen

1. **Datenschutz- & Support-Seite live?** GitHub → Repo `joshmbae/stammtisch-app` →
   Settings → Pages → Branch `main`, Ordner `/docs`. Danach erreichbar unter
   - `https://joshmbae.github.io/stammtisch-app/privacy.html`
   - `https://joshmbae.github.io/stammtisch-app/support.html`
   Die Seiten müssen **vor** dem Einreichen online sein (Apple ruft sie ab).
2. **Impressum:** Eine öffentlich im Store angebotene App braucht in Deutschland
   vermutlich ein Impressum (§ 5 DDG), auch als Privatperson. Die Support-Seite
   nennt bisher nur eine E-Mail. Empfehlung: Impressum-Abschnitt mit ladungsfähiger
   Anschrift auf `support.html` ergänzen (Entwurf, vor Veröffentlichung selbst prüfen
   bzw. rechtlich absichern lassen).
3. **AVV mit Supabase:** Gilt automatisch als Teil der Nutzungsbedingungen, nichts zu unterschreiben
   (https://supabase.com/legal/dpa, Vertragspartner Supabase Pte. Ltd., Singapur; SCCs in Schedule 2).
   Eine Kopie mit Datum für die eigenen Unterlagen speichern (z. B. als PDF).
4. **Prod-Datenbank:** erledigt. `supabase/prod/2026-12-21-feedback.sql` (Feedback-Tabelle
   und Sende-Funktion) ist am 21.12.2026 in `public` gelaufen; der Abgleich mit `dev`
   zeigt nichts Fehlendes, das die App braucht.
   `supabase/seed/demo-mehr-daten.sql` ist nur für dev – **nicht** gegen `public` ausführen.
5. **Build hochladen:**
   ```bash
   eas build --platform all --profile production
   eas submit --platform all --latest
   ```
   Processing dauert 15–60 Minuten; erst dann ist der Build in der Version auswählbar.

## 1. Version 1.11.0 — Seite „Distribution → iOS-App → 1.11.0“

„Neuigkeiten in dieser Version“: Text unten in `docs/release-notes-1.11.0.txt` (419 Zeichen).

### Promotional Text (max. 170 Zeichen, jederzeit ohne Review änderbar)
```
Termine, Kasse, Spiele und Strichliste für eure feste Runde – mit Live-Modus für den Abend und dem Rückblick als Bild für eure WhatsApp-Gruppe.
```
(143 Zeichen)

### Description (max. 4000 Zeichen)
```
DeinStammtisch ist die App für eure feste Runde – ob Kartenabend, Vereinsstammtisch oder Freundeskreis mit eigenen Regeln. Alles, was ihr sonst in Chatgruppen und Zettelwirtschaft verliert, liegt hier an einem Ort.

DER ABEND: VORHER, LIVE, DANACH
Vorher sagt jeder mit einem Tipp zu oder ab, wer noch nicht geantwortet hat, bekommt eine Erinnerung aufs Handy. Nicht alle haben die App? Admins sagen für andere zu oder ab. Zur Startzeit öffnet die App direkt den laufenden Abend: wer da ist, wer zu spät kam, euer Spiel und die Strichliste mit einem Tipp. Danach seht ihr den Abend in Zahlen.

RÜCKBLICK ZUM TEILEN
Nach dem Abend macht die App ein Bild mit eurem Foto vom Abend und den Siegern des Abends – fertig für die WhatsApp-Gruppe.

STRAFEN – WENN IHR WOLLT
Jeder Stammtisch legt seinen Strafenkatalog selbst fest. Strafen aus dem Spiel entstehen automatisch, offene Strafen sind mit einem Tipp beglichen. Keine Strafen bei euch? Ausschalten, dann verschwinden sie überall in der App.

KASSE
Kassenstand, Einnahmen, Ausgaben und Rechnungen, die einer für alle bezahlt hat – mit Übersicht, wer seinen Anteil schon beglichen hat. Den eigenen Anteil zahlt ihr direkt per PayPal zurück.

SPIELE
Eigene Spiele mit eigenen Ereignissen, zum Beispiel Schocken oder Skat. Pro Ereignis ein Zähler, Strafen bei bestimmten Ergebnissen entstehen automatisch.

STRICHLISTE
Bier, Kurze oder Runden – was ihr am Abend mitzählen wollt, kommt auf die Strichliste. Jeder Eintrag bekommt seine eigene Rangliste.

TABELLE
Ranglisten für Teilnahme, Verspätung, Strafen, eure Spiele und die Strichliste, fürs laufende Jahr oder „Allzeit“. Ihr legt fest, ob viel oder wenig gut ist. Wer vorne liegt, trägt das Symbol am Profilbild.

DIE RUNDE
Profile mit Foto und Rollen wie Kassenwart oder Schriftführer, optional mit PIN geschützt. Satzung, Protokolle und Einstellungen an einem Ort. Wer in mehreren Runden ist, wechselt nach dem Abmelden mit einem Tipp.

SCHNELL STARTKLAR
Wer gründet, wählt gleich: mit oder ohne Strafen, welches Spiel und was auf die Strichliste kommt – alles später änderbar. Wer neu dazukommt, wird mit einer kurzen Tour begrüßt.

HELL UND DUNKEL
Ein warmes, ruhiges Design in Hell und Dunkel.

AUCH OHNE NETZ DABEI
Im Funkloch zeigt die App den letzten Stand an.

DATENSCHUTZ
Keine Werbung, kein Tracking, keine Analyse-Dienste. Keine Registrierung mit E-Mail: Ihr legt einen Stammtisch mit Name und Passwort an, die anderen kommen mit dem Einladungscode dazu – auch wer das Passwort vergessen hat. Eigenes Profil und ganzer Stammtisch lassen sich jederzeit in der App löschen.
```
(2585 Zeichen)

### Keywords (max. 100 Zeichen, ohne Leerzeichen nach Komma)
```
stammtisch,verein,kneipenrunde,kasse,strafen,termine,rangliste,schocken,strichliste,skat,vereinsapp
```
(99 Zeichen. Name und Untertitel zählen schon als Suchbegriffe, daher dort nicht wiederholt. Seit 1.10.0 „strichliste“ statt „kartenrunde“.)

### Support URL
```
https://joshmbae.github.io/stammtisch-app/support.html
```

### Marketing URL
Leer lassen (optional).

### Version / Copyright
```
2026 Joshua Bär
```
(Apple ergänzt das ©-Zeichen nicht selbst: Feld ohne „©“ ausfüllen oder „© 2026 Joshua Bär“ eintragen, beides ist üblich.)

### What's New in This Version
Text unten in `docs/release-notes-1.11.0.txt` (419 Zeichen), siehe oben.

## 2. App-Informationen (links unter „Allgemein“)

| Feld | Wert |
|---|---|
| Name | `DeinStammtisch` (14/30) |
| Untertitel | `Termine, Kasse & Strafen` (24/30) |
| Hauptsprache | Deutsch |
| Bundle-ID | `com.diehellen.stammtischapp` |
| SKU | wie bei Anlage vergeben (unveränderlich) |
| Primäre Kategorie | Lifestyle |
| Sekundäre Kategorie | Soziale Netzwerke |
| Inhaltsrechte | „Nein, enthält keine Inhalte Dritter“ |
| Datenschutzrichtlinie-URL | `https://joshmbae.github.io/stammtisch-app/privacy.html` |
| Preis | Kostenlos (Preisstufe 0), alle Länder |
| Verfügbarkeit | Zunächst nur DE/AT/CH ist möglich, sonst alle Länder; Texte sind deutsch |

## 3. Altersfreigabe (Fragebogen)

Alle Fragen mit **Keine / Nein** beantworten, mit zwei Ausnahmen, die ehrlich zu beantworten sind:

| Frage | Antwort | Begründung |
|---|---|---|
| Alkohol, Tabak, Drogen: Verweise/Darstellung | **Selten/Mild** | Bier-Emojis und Rollen wie „Bierwart“, Lieblingsgetränk im Profil |
| Gelegentliche/häufige Simulation von Glücksspiel | Keine | Wetten-Tab wurde entfernt; Würfelspiele werden nur protokolliert, kein Geldeinsatz in der App |
| Echtes Glücksspiel | Nein | |
| Nutzergenerierte Inhalte / Chat | Nein bzw. nur innerhalb geschlossener Gruppen | Kein öffentlicher Feed, kein Chat |
| Unbeschränkter Web-Zugriff | Nein | |

Erwartetes Ergebnis: 4+ oder 9+ (wegen Alkohol-Verweisen). Das ist in Ordnung.

## 4. App-Datenschutz („App Privacy“)

„Datenschutzpraktiken“ → **Daten erfassen: Ja**. **Tracking: überall Nein** (keine Drittanbieter-SDKs, keine Werbe-ID).
Alle erfassten Daten: **mit der Identität verknüpft = Ja**, **Tracking = Nein**, **Zweck = App-Funktionalität**.

| Apple-Kategorie → Datentyp | Quelle in der App |
|---|---|
| Kontaktinfo → Name | Mitgliedsname, Spitzname |
| Kontaktinfo → E-Mail-Adresse | **neu ab 1.11:** freiwillig unter „Feedback geben“, nur für eine Antwort |
| Nutzerinhalte → Fotos oder Videos | Profilbild, Foto zum Termin, Stammtisch-Logo |
| Nutzerinhalte → Sonstige Nutzerinhalte | Notizen, Absagegründe, Strafen- und Kassen-Einträge, Protokolle, Satzung |
| Nutzerinhalte → Kundensupport | **neu ab 1.11:** Text aus „Feedback geben“ |
| Kennungen → Benutzer-ID | anonyme Anmelde-Kennung (Supabase), Zugriff auf Stammtische |
| Kennungen → Geräte-ID | Push-Token (Expo Push Service) |
| Sonstige Daten → Sonstige Datentypen | Geburtsdatum, Beruf, Lieblingsgetränk (freiwillige Profilfelder) |
| Finanzinformationen → Sonstige Finanzinfos | Optional: Beträge in Kasse/Strafen sind interne Buchführung, keine Zahlungsdaten. Konservativ angeben ist unkritisch |

**Erledigt am 23.12.2026:** beide Datentypen in App Store Connect veröffentlicht, Name und Fotos auf „mit der Identität verknüpft“ korrigiert. In der Play Console unter „Datensicherheit“ gehören sie ebenfalls angegeben (E-Mail-Adresse, optional; Nachricht an den Entwickler, optional).

**Nicht erfasst:** Telefon, Standort, Kontakte, Browserverlauf, Nutzungsdaten/Analytics, Diagnosedaten, Zahlungsdaten.

## 5. Screenshots — Stand 1.11.0 (23.12.2026)

Acht Bilder im aktuellen Design, aufgenommen im Simulator iPhone 17 Pro (6,3", 1206 × 2622; Apple nutzt sie für alle iPhone-Größen) gegen den Demo-Stammtisch im dev-Schema, Statusleiste auf 9:41. Als JPEG hochladen (kein Alphakanal). Ablage lokal in `store-assets/iphone-6.3/` (nicht im Repo). Reihenfolge: Home, Live, Zusagen, Schocken, Kasse, Tabelle, Termine, Home dunkel.

**Demo-Stammtisch in `public` vor jeder Einreichung auffrischen:** Der laufende Abend (`demo-live`) endet mit `datum_bis` (zuletzt 06.01.2027), der nächste Termin (`demo-t13`) ist am 14.01.2027. Sind beide vorbei, sehen die Prüfer keinen Live-Abend.

**iPad:** `supportsTablet` ist ab 1.8.0 aus. Es werden keine iPad-Screenshots mehr gebraucht; die App läuft auf dem iPad im iPhone-Modus.

| Reihenfolge | Inhalt | Overlay-Text (optional) |
|---|---|---|
| 1 | Home mit Countdown und Bilanz | Alles für eure Runde auf einen Blick |
| 2 | Termin live (Strafen oder Spiel) | Der Abend läuft – eintragen mit einem Tipp |
| 3 | Rückblick-Bild | Der Abend als Bild für eure Gruppe |
| 4 | Kasse Übersicht | Kasse und Strafen im Griff |
| 5 | Tabelle | Wer führt dieses Jahr? |
| 6 | Termin vorher (Wer kommt) | Zu- und Absagen mit einem Tipp |
| 7 | Dunkel-Modus (Home) | Auch in Dunkel |

## 6. App-Überprüfung (App Review Information)

**Anmeldeinformationen:** „Anmeldung erforderlich“ → **aus**, außer ihr stellt einen Demo-Stammtisch bereit (empfohlen, siehe unten), dann Benutzername = Stammtisch-Name, Passwort = Stammtisch-Passwort.

**Kontakt:** Joshua Bär, Telefonnummer + E-Mail `joshmbaer@googlemail.com`.

**Notizen für das Review (kopierbar):**
```
DeinStammtisch ist eine App zur Organisation privater Stammtisch-Runden (Termine, Kasse, Strafen, Ranglisten). Es gibt keine zentralen Nutzerkonten und keine E-Mail-Registrierung.

Zum Testen entweder
A) mit dem Demo-Stammtisch beitreten:
   Name: [DEMO-NAME]
   Passwort: [DEMO-PASSWORT]
   dann ein vorhandenes Mitglied auswählen (kein PIN nötig),
oder
B) einen eigenen Stammtisch anlegen: Auf "Stammtisch anlegen" tippen, beliebigen Namen und ein Passwort vergeben, danach ein Mitglied-Profil anlegen (Name genügt, PIN optional).

Hinweise:
- Strafen sind reine Spaß-Buchführung innerhalb der Gruppe. Es werden keine Zahlungen abgewickelt und es gibt keine In-App-Käufe. Geldbeträge sind nur interne Anzeige.
- Die App enthält kein Glücksspiel und keine Wetten.
- Inhalte sind nur für Mitglieder der jeweiligen geschlossenen Gruppe sichtbar (kein öffentlicher Feed, kein Chat).
- Konto/Daten löschen: Das eigene Profil lässt sich unter Profil → Bearbeiten → Entfernen löschen, der ganze Stammtisch samt aller Daten unter Runde → Einstellungen → Gefahrenzone.
- Der optionale Zahlungslink (z. B. PayPal-Pool) öffnet nur eine externe Seite, über die sich Freunde untereinander Geld schicken. Die App wickelt keine Zahlungen ab und verkauft nichts.
- „Feedback geben“ (Home → Profilbild) schickt eine Nachricht an den Entwickler. Name und E-Mail-Adresse sind freiwillig und nur für Rückfragen bzw. eine Antwort.
- Push-Benachrichtigungen informieren über Termine, Erinnerungen und Einträge. Die Foto-Mediathek wird nur für optionale Bilder (Profil, Termin, Logo) genutzt; Kamera und Mikrofon nutzt die App nicht.
```

**Demo-Stammtisch:** Das Seed-Skript für die Produktion liegt lokal unter `store-assets/private/seed-prod.sql`, Zugangsdaten und fertiger Prüfer-Text unter `store-assets/private/`. Das Skript einmal im Supabase-SQL-Editor gegen `public` ausführen, vor dem Einreichen.

**Apple-Prüfpunkte, die hier relevant sind:**
- 1.2 (nutzergenerierte Inhalte): Inhalte sind nur in geschlossenen Gruppen sichtbar. Falls Apple nachfragt: Löschfunktion und Kontakt über Support-Seite verweisen.
- 5.1.1(v) (Kontolöschung): Eigenes Profil (Profil → Bearbeiten → Entfernen) und ganzer Stammtisch (Einstellungen → Gefahrenzone) lassen sich in der App löschen, Fotos werden dabei mit gelöscht.
- 3.1.1 (Käufe): Kein Verkauf digitaler Inhalte; der Zahlungslink ist Geld unter Freunden.
- 5.3 (Glücksspiel): Wetten sind entfernt, Hinweis in den Notizen oben.

## 7. Export-Compliance & Content Rights

- Verschlüsselung: `ITSAppUsesNonExemptEncryption: false` ist gesetzt, die Frage entfällt.
- Werbe-ID (IDFA): **Nein**.
- Inhalte Dritter: Nein.

## 8. Build zuordnen & einreichen

1. Version 1.11.0 → „Build“ → „+“ → den hochgeladenen Build auswählen.
2. Alle Pflichtfelder prüfen (Screenshots, Beschreibung, Support-URL, Datenschutz, Review-Kontakt).
3. „Zur Prüfung hinzufügen“ → „Zur Prüfung einreichen“.
4. Release-Methode: „Manuell veröffentlichen“ empfohlen, dann bestimmt ihr den Zeitpunkt nach Freigabe.

Review-Dauer meist 24–48 Stunden.

---

# Android / Google Play

Stand: 30.09.2026. Die Play Console hat den früheren Weg über „Einstellungen →
API-Zugriff" abgelöst — das Dienstkonto wird heute in der **Google Cloud
Console** angelegt und in der Play Console unter **Nutzer und Berechtigungen**
eingeladen. Quelle: [Expos Anleitung](https://expo.fyi/creating-google-service-account).

## Einmalig: Dienstkonto für automatische Uploads

1. **Cloud-Projekt** anlegen, falls noch keins verknüpft ist:
   <https://console.cloud.google.com/projectcreate>
2. **Dienstkonto erstellen**:
   <https://console.cloud.google.com/iam-admin/serviceaccounts> → „Dienstkonto
   erstellen" → Name z. B. `eas-submit` → „Erstellen und schließen".
   Im Cloud-Projekt ist **keine Rolle** nötig, die Rechte kommen aus der Play Console.
3. **E-Mail-Adresse des Dienstkontos kopieren** (endet auf `iam.gserviceaccount.com`).
4. **Schlüssel erzeugen**: beim Dienstkonto „Schlüssel verwalten → Neuen Schlüssel
   erstellen → JSON". Die Datei gehört **nicht ins Repo** — `.gitignore` fängt die
   üblichen Namen ab, aber sie wird ohnehin nur einmal gebraucht.
5. **API aktivieren**: [Google Play Android Developer API](https://console.cloud.google.com/apis/library/androidpublisher.googleapis.com)
   → „Aktivieren". Ohne diesen Schritt scheitert der Upload mit einer
   unverständlichen Fehlermeldung.
6. **In der Play Console einladen**: Play Console → „Nutzer und Berechtigungen" →
   „Neue Nutzer einladen" → Dienstkonto-E-Mail einfügen → App auswählen → Rechte:
   - App-Zugriff: App-Informationen ansehen (schreibgeschützt)
   - Entwurfs-Apps bearbeiten und löschen
   - Releases: in Produktion veröffentlichen, in Testkanälen veröffentlichen,
     Testkanäle verwalten
   - Store-Präsenz verwalten
7. **Schlüssel hochladen**: beim ersten `eas submit --platform android` fragt die
   CLI nach der JSON-Datei und legt sie bei EAS ab. Danach kann die lokale Datei weg.

## Versionshinweise für Google Play (max. 500 Zeichen)

Play Console → Release → „Versionshinweise“ → Deutsch (de-DE): derselbe Text wie im App Store,
unten in `docs/release-notes-1.11.0.txt`. `eas submit` überträgt die Hinweise nicht, sie sind in
der Console einzutragen.

## Bei jedem Release

```bash
eas build --platform all --profile production
eas submit --platform all --latest
```

`eas.json` schickt Android seit 20.11.2026 in den Track **`alpha`** (geschlossener Test),
weil das Konto noch keinen Produktionszugriff hat (siehe unten). Nach der Freigabe
wieder `production` eintragen.

## Geschlossener Test → Produktionszugriff (Stand 23.12.2026: läuft, noch weniger als 12 Tester)

Google verlangt bei privaten Entwicklerkonten (angelegt nach dem 13.11.2023) vor der
ersten öffentlichen Version: **mindestens 12 Tester, 14 Tage am Stück** im geschlossenen
Test, danach Produktionszugriff beantragen.

1. **Tester über eine Google-Gruppe** (statt einzelne Adressen einzusammeln):
   <https://groups.google.com> → „Gruppe erstellen“, z. B. „DeinStammtisch Test“ →
   Beitritt: „Jeder im Web kann beitreten“; Mitgliederliste sehen: **nur Inhaber** (sonst sehen
   Tester die Adressen der anderen); Beiträge schreiben: nur Inhaber. Dann Play Console →
   Testen und veröffentlichen → Testen → **Geschlossener Test** → Track „Alpha“ → Tab
   **Tester** → „Google Groups“ → Gruppenadresse eintragen → speichern.
   Lieber 15–20 als genau 12: Wer sich zwischendurch abmeldet, zählt nicht mehr, und die
   14 Tage zählen erst, wenn 12 gleichzeitig dabei sind.
   **Vorsicht:** Wer noch im *internen* Test angemeldet ist, bekommt den geschlossenen nicht
   und muss sich dort erst abmelden.
2. **Release erstellen:** im selben Track „Neuen Release erstellen“ → die `.aab` hochladen
   (aktuell 1.11.0, versionCode 13) → Versionshinweise aus `docs/release-notes-1.11.0.txt` →
   „Roll-out für geschlossenen Test starten“. Die erste Prüfung kann ein paar Tage dauern.
3. **Feedback-Kanal** angeben (Pflichtfeld im Track): E-Mail-Adresse oder Link, z. B. die
   Support-Seite.
4. **Link verteilen:** Im Tab „Tester“ steht nach der Freigabe der **Opt-in-Link**
   („Über das Web teilnehmen“). Den mit dem Einladungstext unten an die Tester schicken.
5. **14 Tage warten.** Tester sollen die App installiert lassen und ab und zu öffnen –
   Google schaut, ob wirklich getestet wird.
6. **Produktionszugriff beantragen:** Dashboard → „Produktionszugriff beantragen“.
   Fragen ehrlich und konkret beantworten (wer getestet hat: Mitglieder echter
   Stammtische; was sich durch Feedback geändert hat: z. B. Strafen optional, Erinnern per
   Mitteilung, Einladungscode). Antwort meist innerhalb von 7 Tagen.
7. **Freigegeben:** Produktion → „Release aus Test übernehmen“ (gleiche `.aab`, kein neuer
   Build) → Roll-out. Danach `eas.json` wieder auf `"track": "production"` stellen.

Bis dahin können künftige Versionen ganz normal per `eas submit --platform android --latest`
in den Alpha-Track gehen; die Tester bekommen sie als Update.

### Einladungstext für Tester (WhatsApp)
```
Hi! Ich brauche kurz deine Hilfe 🍻 Unsere Stammtisch-App „DeinStammtisch“ soll in den Play Store. Google verlangt vorher 12 Leute mit Android, die sie 14 Tage lang testen. Dauert 2 Minuten:

1. Der Gruppe beitreten (mit dem Google-Konto von deinem Handy):
[GRUPPEN-LINK]
2. Hier auf „Tester werden“ tippen:
[OPT-IN-LINK]
3. Die App über den Link auf dieser Seite installieren und einmal öffnen.

Bitte mindestens 14 Tage angemeldet bleiben und ab und zu reinschauen. Danke! 🙏
```

**Achtung bei der allerersten Veröffentlichung:** Die Google-API darf keinen
neuen Store-Eintrag anlegen. War die App noch nie im Play Store, muss die erste
`.aab` von Hand über die Console hochgeladen werden; ab dem zweiten Mal
übernimmt `eas submit`.
