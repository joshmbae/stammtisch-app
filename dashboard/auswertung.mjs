// Reine Auswertung: Rohdaten rein, Kennzahlen raus. Kein Netz, keine Uhr –
// „jetzt“ kommt von außen, damit sich alles testen lässt (auswertung.test.mjs).

const TAG = 86_400_000;

/** Demo-Stammtisch für die App-Prüfung bei Apple/Google. Darf nie gelöscht werden. */
export const DEMO_ID = "00000000-0000-4000-8000-00000000d3a0";
/** Joshuas eigene Runde: dominiert die Zahlen, deshalb ausblendbar. */
export const EIGENE_ID = "b3e53e9c-4fe7-4135-b798-83ca04796626";

/** Fristen in Tagen. */
export const FRIST = { aktiv: 28, neu: 14, test: 14, leer: 14, solo: 60, schlaeft: 90 };

const BEREICHE = {
  Termine: /^termin_/,
  Strafen: /^straf_/,
  Spiele: /^(spiel|schock)_/,
  Kasse: /^(kasse|abendkosten)_/,
  Protokoll: /^protokoll_/,
};

const zeit = (w) => (w ? new Date(w).getTime() : 0);
const istTest = (name) => /test/i.test(name);
/** „Blaue © Runde“ und „Blaue Runde“ sind dieselbe Runde, zweimal angelegt. */
const kern = (name) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

function montag(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}
const tagText = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function gruppiere(zeilen, schluessel) {
  const m = new Map();
  for (const z of zeilen) {
    const k = schluessel(z);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(z);
  }
  return m;
}

/** Status und Aufräum-Empfehlung einer Gruppe. `empfehlung`: null | "loeschen" | "pruefen". */
function beurteile(g) {
  if (g.art === "demo") return { status: "demo", empfehlung: null, grund: "Demo für die App-Prüfung – nicht löschen" };

  const status =
    g.aktionen28 > 0 && g.mitglieder >= 2 ? "aktiv"
    : g.alter <= FRIST.neu ? "neu"
    : g.mitglieder <= 1 && !g.abende ? "nie gestartet"
    : g.ruhig <= FRIST.schlaeft ? "ruhig"
    : "eingeschlafen";

  const seit = `seit ${g.ruhig} Tagen kein Lebenszeichen`;
  let empfehlung = null;
  let grund = "";
  if (g.art === "test" && g.ruhig > FRIST.test) {
    [empfehlung, grund] = ["loeschen", `Testgruppe, ${seit}`];
  } else if (g.mitglieder === 0 && g.ruhig > FRIST.leer) {
    [empfehlung, grund] = ["loeschen", `Kein einziges Profil, ${seit}`];
  } else if (g.mitglieder <= 1 && !g.naechster && g.ruhig > FRIST.solo) {
    [empfehlung, grund] = ["loeschen", `Nur ein Profil, nichts geplant, ${seit}`];
  } else if (g.doppeltVon && g.ruhig > FRIST.leer) {
    [empfehlung, grund] = ["pruefen", `Vermutlich doppelt angelegt, genutzt wird „${g.doppeltVon}“`];
  } else if (status === "eingeschlafen") {
    [empfehlung, grund] = ["pruefen", `${g.mitglieder} Profile, ${seit}`];
  }
  return { status, empfehlung, grund };
}

export function werteAus(roh, { jetzt = Date.now(), ohneEigene = false } = {}) {
  const heute = tagText(new Date(jetzt));
  const tageHer = (ms) => Math.max(0, Math.floor((jetzt - ms) / TAG));
  const vonGruppe = (z) => z.stammtisch_id;

  const mitglieder = gruppiere(roh.members, vonGruppe);
  const termine = gruppiere(roh.termine, vonGruppe);
  const log = gruppiere(roh.activity_log, vonGruppe);
  const geraete = gruppiere(roh.stammtisch_access, vonGruppe);
  const gruppeVonMitglied = new Map(roh.members.map((m) => [m.id, m.stammtisch_id]));
  const push = gruppiere(roh.push_tokens, (p) => gruppeVonMitglied.get(p.member_id));

  const gruppen = roh.stammtische.map((s) => {
    const m = mitglieder.get(s.id) ?? [];
    const t = termine.get(s.id) ?? [];
    const l = log.get(s.id) ?? [];
    const a = geraete.get(s.id) ?? [];
    const p = push.get(s.id) ?? [];
    // Nicht jede Nutzung landet im activity_log. Push-Token werden bei der
    // Anmeldung aufgefrischt und zeigen auch stille Mitleser.
    const letztes = Math.max(
      zeit(s.created_at),
      ...l.map((z) => zeit(z.created_at)),
      ...m.map((z) => zeit(z.created_at)),
      ...a.map((z) => zeit(z.created_at)),
      ...p.map((z) => zeit(z.updated_at)),
      ...t.flatMap((z) => [zeit(z.created_at), zeit(z.started_at), zeit(z.ended_at)]),
    );
    return {
      id: s.id,
      name: s.name,
      art: s.id === DEMO_ID ? "demo" : istTest(s.name) ? "test" : "echt",
      eigene: s.id === EIGENE_ID,
      angelegt: s.created_at,
      alter: tageHer(zeit(s.created_at)),
      mitglieder: m.length,
      geraete: a.length,
      termine: t.length,
      abende: t.filter((z) => z.started_at || z.ended_at).length,
      naechster: t.map((z) => z.datum).filter((d) => d && d >= heute).sort()[0] ?? null,
      aktionen: l.length,
      aktionen28: l.filter((z) => jetzt - zeit(z.created_at) < FRIST.aktiv * TAG).length,
      letztes: new Date(letztes).toISOString(),
      ruhig: tageHer(letztes),
      doppeltVon: null,
    };
  });

  for (const gleiche of gruppiere(gruppen.filter((g) => g.art === "echt"), (g) => kern(g.name) || g.id).values()) {
    if (gleiche.length < 2) continue;
    const [haupt, ...rest] = [...gleiche].sort(
      (a, b) => b.mitglieder - a.mitglieder || b.aktionen - a.aktionen || a.angelegt.localeCompare(b.angelegt),
    );
    for (const g of rest) g.doppeltVon = haupt.name;
  }
  for (const g of gruppen) Object.assign(g, beurteile(g));

  // Kennzahlen nur aus echten Gruppen: Tests und Demo würden alles schönen.
  const basis = gruppen.filter((g) => g.art === "echt" && !(ohneEigene && g.eigene));
  const ids = new Set(basis.map((g) => g.id));
  const mehrere = new Set(basis.filter((g) => g.mitglieder >= 2).map((g) => g.id));
  const eintraege = roh.activity_log
    .filter((z) => ids.has(z.stammtisch_id))
    .map((z) => ({ ...z, ms: zeit(z.created_at) }));

  const fenster = (vonTagen, bisTagen) => {
    const drin = (ms) => jetzt - ms >= bisTagen * TAG && jetzt - ms < vonTagen * TAG;
    const e = eintraege.filter((z) => drin(z.ms));
    return {
      aktiv: new Set(e.filter((z) => mehrere.has(z.stammtisch_id)).map((z) => z.stammtisch_id)).size,
      personen: new Set(e.map((z) => z.actor_member_id).filter(Boolean)).size,
      neu: basis.filter((g) => drin(zeit(g.angelegt))).length,
    };
  };
  const reif = basis.filter((g) => g.alter >= FRIST.aktiv);

  const start = montag(jetzt);
  const wochen = Array.from({ length: 16 }, (_, i) => {
    const von = new Date(start);
    von.setDate(von.getDate() - 7 * (15 - i));
    const bis = new Date(von);
    bis.setDate(bis.getDate() + 7);
    const drin = (ms) => ms >= von.getTime() && ms < bis.getTime();
    return {
      woche: tagText(von),
      laufend: i === 15,
      aktiv: new Set(eintraege.filter((z) => drin(z.ms) && mehrere.has(z.stammtisch_id)).map((z) => z.stammtisch_id)).size,
      neu: basis.filter((g) => drin(zeit(g.angelegt))).length,
    };
  });

  const e28 = eintraege.filter((z) => jetzt - z.ms < FRIST.aktiv * TAG);
  const jeGruppe = [...gruppiere(e28, vonGruppe)].sort((a, b) => b[1].length - a[1].length);

  return {
    stand: new Date(jetzt).toISOString(),
    basis: basis.length,
    ausgeblendet: gruppen.length - basis.length,
    jetzt28: fenster(28, 0),
    davor28: fenster(56, 28),
    bleiben: { von: reif.length, aktiv: reif.filter((g) => g.status === "aktiv").length },
    groesste: jeGruppe.length
      ? { name: gruppen.find((g) => g.id === jeGruppe[0][0]).name, anteil: jeGruppe[0][1].length / e28.length }
      : null,
    wochen,
    stufen: [
      ["Angelegt", basis.length],
      ["Mindestens 2 Profile", basis.filter((g) => g.mitglieder >= 2).length],
      ["Mindestens 2 Geräte", basis.filter((g) => g.geraete >= 2).length],
      ["Termin angelegt", basis.filter((g) => g.termine > 0).length],
      ["Abend live geführt", basis.filter((g) => g.abende > 0).length],
    ],
    bereiche: Object.entries(BEREICHE)
      .map(([name, re]) => [name, new Set(e28.filter((z) => re.test(z.action_type)).map((z) => z.stammtisch_id)).size])
      .sort((a, b) => b[1] - a[1]),
    gruppen: gruppen.sort((a, b) => b.letztes.localeCompare(a.letztes)),
  };
}
