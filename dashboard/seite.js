// Alle Texte aus der Datenbank kommen von Nutzern: immer als Textknoten, nie als HTML.
const $ = (id) => document.getElementById(id);

function h(tag, attrs = {}, ...kinder) {
  const el = tag.startsWith("svg:")
    ? document.createElementNS("http://www.w3.org/2000/svg", tag.slice(4))
    : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kinder.flat().filter((k) => k != null && k !== false));
  return el;
}

const datum = (iso, opt = { day: "2-digit", month: "2-digit", year: "2-digit" }) => new Date(iso).toLocaleDateString("de-DE", opt);
const kurz = (iso) => datum(`${iso}T12:00:00`, { day: "numeric", month: "numeric" });
const vor = (tage) => (tage === 0 ? "heute" : tage === 1 ? "gestern" : `vor ${tage} Tagen`);
const zahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;

const TABS = ["ueberblick", "stammtische", "feedback"];
const zustand = { daten: null, gruppen: "alle", feedback: "offen", lauf: 0 };
const tab = () => (TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "ueberblick");

let meldungTimer;
function melde(text) {
  $("meldung").textContent = text;
  $("meldung").hidden = false;
  clearTimeout(meldungTimer);
  meldungTimer = setTimeout(() => ($("meldung").hidden = true), 3500);
}
async function kopiere(text, ok) {
  try {
    await navigator.clipboard.writeText(text);
    melde(ok);
  } catch {
    melde(`Kopieren ging nicht. Text: ${text}`);
  }
}

// ─── Diagramme ───────────────────────────────────────────────────────────────

function mitTipp(g, text) {
  const zeige = () => {
    const r = g.getBoundingClientRect();
    const t = $("tipp");
    t.textContent = text;
    t.hidden = false;
    t.style.left = `${Math.max(8, Math.min(innerWidth - t.offsetWidth - 8, r.x + r.width / 2 - t.offsetWidth / 2))}px`;
    t.style.top = `${Math.max(8, r.y - t.offsetHeight - 6)}px`;
  };
  const weg = () => ($("tipp").hidden = true);
  for (const e of ["pointerenter", "focus"]) g.addEventListener(e, zeige);
  for (const e of ["pointerleave", "blur"]) g.addEventListener(e, weg);
  return g;
}

const tabelle = (kopf, zeilen) =>
  h("details", {}, h("summary", {}, "Als Tabelle"),
    h("table", {}, h("tr", {}, kopf.map((k, i) => h("th", { class: i ? "r" : null }, k))),
      zeilen.map((z) => h("tr", {}, z.map((w, i) => h("td", { class: i ? "r" : null }, String(w)))))));

/** Oben gerundeter Balken, unten gerade. */
const saeule = (x, y, b, hoehe) => {
  const r = Math.min(4, hoehe);
  return `M${x},${y + hoehe}V${y + r}Q${x},${y} ${x + r},${y}H${x + b - r}Q${x + b},${y} ${x + b},${y + r}V${y + hoehe}Z`;
};

function wochenDiagramm(titel, text, wochen, feld) {
  const B = 520, H = 180, L = 26, U = 24, O = 16;
  const roh = Math.max(4, ...wochen.map((w) => w[feld]));
  const schritt = Math.ceil(roh / 4);
  const max = schritt * 4;
  const y = (w) => O + (H - O - U) * (1 - w / max);
  const band = (B - L - 8) / wochen.length;
  const svg = h("svg:svg", { viewBox: `0 0 ${B} ${H}`, role: "group", "aria-label": titel });
  for (let i = 0; i <= 4; i++) {
    svg.append(h("svg:line", { class: "achse", x1: L, x2: B, y1: y(i * schritt), y2: y(i * schritt) }),
      h("svg:text", { x: L - 8, y: y(i * schritt) + 4, "text-anchor": "end" }, String(i * schritt)));
  }
  wochen.forEach((w, i) => {
    const x = L + i * band;
    const hinweis = `${w[feld]} · Woche ab ${kurz(w.woche)}${w.laufend ? " (läuft noch)" : ""}`;
    svg.append(mitTipp(h("svg:g", { class: "treffer", tabindex: 0, role: "img", "aria-label": hinweis },
      h("svg:rect", { x, y: O, width: band, height: H - O - U, fill: "transparent" }),
      w[feld] ? h("svg:path", { class: `balken${w.laufend ? " laufend" : ""}`, d: saeule(x + (band - 18) / 2, y(w[feld]), 18, y(0) - y(w[feld])) }) : null,
    ), hinweis));
    if ((wochen.length - 1 - i) % 3 === 0) svg.append(h("svg:text", { x: x + band / 2, y: H - 6, "text-anchor": "middle" }, kurz(w.woche)));
  });
  return h("section", { class: "karte" }, h("h2", {}, titel), h("p", { class: "leise" }, text), svg,
    tabelle(["Woche ab", "Anzahl"], wochen.map((w) => [kurz(w.woche), w[feld]])));
}

function querDiagramm(titel, text, zeilen, von) {
  const B = 520, Z = 34, L = 170;
  const svg = h("svg:svg", { viewBox: `0 0 ${B} ${zeilen.length * Z}`, role: "group", "aria-label": titel });
  zeilen.forEach(([name, n], i) => {
    const b = von ? ((B - L - 40) * n) / von : 0;
    const hinweis = `${name}: ${n} von ${von}`;
    const r = Math.min(4, b);
    svg.append(mitTipp(h("svg:g", { class: "treffer", tabindex: 0, role: "img", "aria-label": hinweis },
      h("svg:rect", { x: 0, y: i * Z, width: B, height: Z, fill: "transparent" }),
      h("svg:text", { class: "name", x: 0, y: i * Z + 21 }, name),
      b ? h("svg:path", { class: "balken", d: `M${L},${i * Z + 8}h${b - r}q${r},0 ${r},${r}v${18 - 2 * r}q0,${r} ${-r},${r}h${r - b}z` }) : null,
      h("svg:text", { class: "zahl", x: L + b + 8, y: i * Z + 21 }, String(n)),
    ), hinweis));
  });
  return h("section", { class: "karte" }, h("h2", {}, titel), h("p", { class: "leise" }, text), svg);
}

// ─── Überblick ───────────────────────────────────────────────────────────────

const kachel = (name, wert, text) =>
  h("section", { class: "karte" }, h("p", { class: "leise" }, name), h("p", { class: "wert" }, String(wert)), h("p", { class: "leise" }, text));

const geheZu = (ziel, filter) => () => {
  Object.assign(zustand, filter);
  if (tab() === ziel) zeichne();
  else location.hash = ziel;
};

function ueberblick(d) {
  const offen = d.feedback.filter((f) => f.status === "neu");
  const antwort = d.feedback.filter((f) => f.email);
  const weg = d.gruppen.filter((g) => g.empfehlung === "loeschen");
  const pruefen = d.gruppen.filter((g) => g.empfehlung === "pruefen");
  const zuTun = [
    offen.length && [`${zahl(offen.length, "neue Rückmeldung", "neue Rückmeldungen")} sichten`, geheZu("feedback", { feedback: "offen" })],
    antwort.length && [`${zahl(antwort.length, "Person wartet", "Personen warten")} auf eine Antwort`, geheZu("feedback", { feedback: "antwort" })],
    weg.length && [`${zahl(weg.length, "Stammtisch kann", "Stammtische können")} gelöscht werden`, geheZu("stammtische", { gruppen: "loeschen" })],
    pruefen.length && [`${zahl(pruefen.length, "Stammtisch", "Stammtische")} prüfen (doppelt oder eingeschlafen)`, geheZu("stammtische", { gruppen: "pruefen" })],
    d.betrieb.fehlversuche > 20 && [`${d.betrieb.fehlversuche} falsche Passwort- oder PIN-Versuche in 24 Stunden`, null],
  ].filter(Boolean);
  const v = (n) => `vorherige 28 Tage: ${n}`;

  return [
    h("div", { class: "kacheln" },
      kachel("Aktive Stammtische (28 Tage)", d.jetzt28.aktiv, `${v(d.davor28.aktiv)} · insgesamt ${d.basis}`),
      kachel("Neue Stammtische (28 Tage)", d.jetzt28.neu, v(d.davor28.neu)),
      kachel("Aktive Personen (28 Tage)", d.jetzt28.personen, v(d.davor28.personen)),
      kachel("Bleiben dabei", `${d.bleiben.aktiv} von ${d.bleiben.von}`, "Gruppen älter als 28 Tage, die noch aktiv sind")),
    d.groesste?.anteil >= 0.4 &&
      h("p", { class: "hinweis" }, `${Math.round(d.groesste.anteil * 100)} % aller Aktionen der letzten 28 Tage kommen von „${d.groesste.name}“. Gruppen zählen sagt hier mehr als Aktionen zählen.`),
    h("div", { class: "raster" },
      h("section", { class: "karte" }, h("h2", {}, "Zu tun"),
        zuTun.length
          ? h("ul", { class: "liste" }, zuTun.map(([text, los]) => h("li", {}, text, los && h("button", { onclick: los }, "Ansehen"))))
          : h("p", { class: "leise" }, "Nichts offen. Prost!")),
      h("section", { class: "karte" }, h("h2", {}, "Technik"),
        h("ul", { class: "liste" },
          h("li", {}, "Datenbank", h("span", { class: "marke gut" }, `✓ erreichbar, ${d.betrieb.dauer} ms`)),
          h("li", {}, "Falsche Passwörter/PINs (24 h)", h("span", {}, String(d.betrieb.fehlversuche))),
          h("li", {}, "Abstürze iPhone", h("a", { class: "knopf", href: "https://appstoreconnect.apple.com/analytics", target: "_blank", rel: "noreferrer" }, "App Store Connect")),
          h("li", {}, "Abstürze Android", h("a", { class: "knopf", href: "https://play.google.com/console", target: "_blank", rel: "noreferrer" }, "Play Console"))))),
    h("div", { class: "raster" },
      wochenDiagramm("Aktive Stammtische pro Woche", "Mindestens 2 Profile und eine Aktion. Letzte Woche läuft noch.", d.wochen, "aktiv"),
      wochenDiagramm("Neue Stammtische pro Woche", "Ohne inzwischen gelöschte Gruppen", d.wochen, "neu")),
    h("div", { class: "raster" },
      querDiagramm("Wie weit kommen Stammtische?", `Alle ${d.basis} Gruppen, seit Beginn`, d.stufen, d.basis),
      querDiagramm("Was wird genutzt?", "Gruppen mit mindestens einer Aktion in 28 Tagen", d.bereiche, d.basis)),
  ];
}

// ─── Stammtische ─────────────────────────────────────────────────────────────

const STATUS_FARBE = { aktiv: "gut", neu: "gut", ruhig: "warn", eingeschlafen: "rot" };
const GRUPPEN_FILTER = {
  alle: ["Alle", () => true],
  aktiv: ["Aktiv", (g) => g.status === "aktiv"],
  neu: ["Neu", (g) => g.status === "neu"],
  loeschen: ["Löschen", (g) => g.empfehlung === "loeschen"],
  pruefen: ["Prüfen", (g) => g.empfehlung === "pruefen"],
  test: ["Test und Demo", (g) => g.art !== "echt"],
};

const filterLeiste = (filter, liste, aktiv, setze) =>
  h("div", { class: "filter" }, Object.entries(filter).map(([k, [name, f]]) =>
    h("button", { "aria-pressed": String(k === aktiv), onclick: () => { setze(k); zeichne(); } }, `${name} (${liste.filter(f).length})`)));

function stammtische(d) {
  const liste = d.gruppen.filter(GRUPPEN_FILTER[zustand.gruppen][1]);
  return [
    filterLeiste(GRUPPEN_FILTER, d.gruppen, zustand.gruppen, (k) => (zustand.gruppen = k)),
    h("div", { class: "karte breit" },
      liste.length === 0 ? h("p", { class: "leise" }, "Keine Stammtische in dieser Ansicht.") :
      h("table", {},
        h("tr", {}, [["Stammtisch"], ["Status"], ["Profile", 1], ["Geräte", 1], ["Termine", 1], ["Aktionen*", 1], ["Lebenszeichen"], ["Geplant"], ["Empfehlung"], [""]]
          .map(([t, r]) => h("th", { class: r ? "r" : null }, t))),
        liste.map((g) => h("tr", {},
          h("td", { class: "name-zelle" }, g.name, h("div", { class: "leise" }, `seit ${datum(g.angelegt)}${g.art === "test" ? " · Test" : ""}`)),
          h("td", {}, h("span", { class: `marke ${STATUS_FARBE[g.status] ?? ""}` }, g.status)),
          h("td", { class: "r" }, String(g.mitglieder)),
          h("td", { class: "r" }, String(g.geraete)),
          h("td", { class: "r" }, String(g.termine)),
          h("td", { class: "r" }, String(g.aktionen28)),
          h("td", {}, vor(g.ruhig)),
          h("td", {}, g.naechster ? datum(`${g.naechster}T12:00:00`) : "–"),
          h("td", { class: "grund" },
            g.empfehlung && h("span", { class: `marke ${g.empfehlung === "loeschen" ? "rot" : "warn"}` }, g.empfehlung === "loeschen" ? "Löschen" : "Prüfen"),
            g.grund && h("div", { class: "leise" }, g.grund)),
          h("td", {}, h("button", { onclick: () => kopiere(g.id, `ID von „${g.name}“ kopiert`), "aria-label": `ID von ${g.name} kopieren` }, "ID")))))),
    h("p", { class: "leise", style: "margin-top:12px" }, "* in den letzten 28 Tagen. Das Dashboard löscht nichts. Lebenszeichen = letzte Aktion, neues Profil oder Gerät oder aufgefrischte Push-Anmeldung (nur iPhone). Reines Lesen ohne Push bleibt unsichtbar."),
  ];
}

// ─── Feedback ────────────────────────────────────────────────────────────────

const ART = { fehler: "🐞 Fehler", idee: "💡 Idee", sonstiges: "💬 Sonstiges" };
const FEEDBACK_FILTER = {
  offen: ["Neu", (f) => f.status === "neu"],
  antwort: ["Wartet auf Antwort", (f) => f.email],
  eingeplant: ["Eingeplant", (f) => f.status === "eingeplant"],
  fertig: ["Erledigt und verworfen", (f) => f.status === "erledigt" || f.status === "verworfen"],
};

async function aendere(f, aenderung, ok) {
  try {
    const r = await fetch("/api/feedback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ schema: $("schema").value, id: f.id, ...aenderung }),
    });
    if (!r.ok) throw new Error((await r.json()).fehler);
    melde(ok);
    await lade();
  } catch (e) {
    melde(`Nicht gespeichert: ${e.message}`);
  }
}

function antwortLink(f) {
  const text = `Hallo${f.von ? ` ${f.von}` : ""},\n\ndanke für dein Feedback zu DeinStammtisch:\n\n„${f.text}“\n\n\n\nViele Grüße\nJoshua`;
  return `mailto:${encodeURIComponent(f.email)}?subject=${encodeURIComponent("Dein Feedback zu DeinStammtisch")}&body=${encodeURIComponent(text)}`;
}

function feedbackKarte(f) {
  const setze = (status, ok) => () => aendere(f, { status }, ok);
  const knoepfe = {
    neu: [
      h("button", { class: "haupt", onclick: setze("eingeplant", "Eingeplant") }, "Einplanen"),
      h("button", { onclick: setze("erledigt", "Erledigt") }, "Erledigt"),
      h("button", { onclick: setze("verworfen", "Verworfen") }, "Verwerfen"),
    ],
    eingeplant: [
      h("button", { class: "haupt", onclick: () => kopiere(`/feedback-loop ${f.id}`, "Auftrag kopiert. In Claude Code einfügen.") }, "Auftrag kopieren"),
      h("button", { onclick: setze("erledigt", "Erledigt") }, "Erledigt"),
      h("button", { onclick: setze("neu", "Zurück auf neu") }, "Nicht mehr einplanen"),
    ],
  }[f.status] ?? [h("button", { onclick: setze("neu", "Wieder offen") }, "Wieder öffnen")];

  return h("article", { class: "karte fb" },
    h("div", { class: "leise" },
      [ART[f.art], datum(f.created_at), f.app_version && `Version ${f.app_version}`, f.plattform, f.von && `von ${f.von}`, f.stammtisch, f.status === "verworfen" && "verworfen"].filter(Boolean).join(" · ")),
    h("blockquote", {}, f.text),
    f.commits.map((c) => h("p", { class: "leise" }, "Umgesetzt in ", h("code", {}, c.hash), ` ${c.titel}`)),
    h("div", { class: "zeile" }, knoepfe,
      f.email && h("a", { class: "knopf", href: antwortLink(f) }, `✉️ ${f.email}`),
      f.email && h("button", { onclick: () => confirm("Hast du geantwortet? Die E-Mail-Adresse wird endgültig gelöscht.") && aendere(f, { emailLoeschen: true }, "Adresse gelöscht") }, "Beantwortet, Adresse löschen")));
}

function feedback(d) {
  const liste = d.feedback.filter(FEEDBACK_FILTER[zustand.feedback][1]);
  const eingeplant = d.feedback.filter((f) => f.status === "eingeplant").length;
  return [
    filterLeiste(FEEDBACK_FILTER, d.feedback, zustand.feedback, (k) => (zustand.feedback = k)),
    liste.length ? liste.map(feedbackKarte)
      : h("p", { class: "karte leise" }, d.feedback.length ? "Nichts in dieser Ansicht." : "Noch kein Feedback. Es kommt mit App-Version 1.11 über „Feedback geben“ herein."),
    h("section", { class: "karte", style: "margin-top:14px" }, h("h2", {}, "Vom Feedback zum Feature"),
      h("ol", { class: "schritte" },
        h("li", {}, "Du planst hier ein, was gebaut werden soll. Das ist deine Freigabe."),
        h("li", {}, "In Claude Code: ", h("code", {}, "/feedback-loop"), " – Claude fasst zusammen, schlägt eine Lösung vor und baut nach deinem Ja."),
        h("li", {}, "Der Commit erscheint hier am Feedback."),
        h("li", {}, "Nach dem Release: antworten, Adresse löschen, auf erledigt setzen.")),
      eingeplant > 0 && h("div", { class: "zeile", style: "margin-top:12px" },
        h("button", { onclick: () => kopiere("/feedback-loop", "Auftrag kopiert. In Claude Code einfügen.") }, eingeplant === 1 ? "Auftrag für das eingeplante Feedback kopieren" : `Auftrag für alle ${eingeplant} eingeplanten kopieren`))),
  ];
}

// ─── Laden und Zeichnen ──────────────────────────────────────────────────────

const einrichten = () => h("section", { class: "karte" }, h("h2", {}, "Einmal einrichten"),
  h("ol", { class: "schritte" },
    h("li", {}, "In Supabase unter Project Settings → API Keys einen neuen Secret key „dashboard“ anlegen."),
    h("li", {}, "Datei ", h("code", {}, "dashboard/.env.example"), " kopieren nach ", h("code", {}, "dashboard/.env.local"), "."),
    h("li", {}, "Schlüssel hinter ", h("code", {}, "SUPABASE_SECRET_KEY="), " eintragen und hier aktualisieren.")),
  h("p", { class: "leise", style: "margin-top:10px" }, "Der Schlüssel sieht alle Daten. Er bleibt auf diesem Rechner und gehört weder ins Repo noch in einen Chat."));

function zeichne() {
  const t = tab();
  $("tipp").hidden = true;
  for (const b of document.querySelectorAll("nav button")) {
    if (b.dataset.tab === t) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  const d = zustand.daten;
  if (!d) return;
  $("inhalt").replaceChildren(...{ ueberblick, stammtische, feedback }[t](d).flat().filter(Boolean));
}

async function lade() {
  const lauf = ++zustand.lauf;
  $("inhalt").classList.add("laedt");
  try {
    const r = await fetch(`/api/daten?schema=${$("schema").value}&ohneEigene=${$("ohneEigene").checked ? 1 : 0}`);
    const d = await r.json();
    if (lauf !== zustand.lauf) return;
    if (!r.ok) {
      zustand.daten = null;
      $("stand").textContent = "Keine Daten";
      $("fuss").textContent = "";
      $("inhalt").replaceChildren(r.status === 428 ? einrichten() : h("p", { class: "hinweis" }, d.fehler));
      return;
    }
    zustand.daten = d;
    $("stand").textContent = `Stand ${new Date(d.stand).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`;
    $("fuss").textContent = `Kennzahlen ohne ${zahl(d.ausgeblendet, "Gruppe", "Gruppen")} (Test, Demo${$("ohneEigene").checked ? ", die_hellen" : ""}). Läuft nur auf diesem Rechner.`;
    zeichne();
  } catch {
    if (lauf !== zustand.lauf) return;
    zustand.daten = null;
    $("stand").textContent = "Keine Daten";
    $("inhalt").replaceChildren(h("p", { class: "hinweis" }, "Der Dashboard-Server läuft nicht. Starte ihn mit npm run dashboard."));
  } finally {
    if (lauf === zustand.lauf) $("inhalt").classList.remove("laedt");
  }
}

for (const b of document.querySelectorAll("nav button")) b.addEventListener("click", () => (location.hash = b.dataset.tab));
addEventListener("hashchange", zeichne);
$("neu").addEventListener("click", lade);
$("schema").addEventListener("change", lade);
$("ohneEigene").addEventListener("change", lade);
zeichne();
lade();
