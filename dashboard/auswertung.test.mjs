import test from "node:test";
import assert from "node:assert/strict";
import { werteAus, DEMO_ID, EIGENE_ID } from "./auswertung.mjs";

const JETZT = new Date("2026-12-21T12:00:00Z").getTime();
const vor = (tage) => new Date(JETZT - tage * 86_400_000).toISOString();

/** Baut Rohdaten aus knappen Beschreibungen. */
function roh(...gruppen) {
  const r = { stammtische: [], members: [], termine: [], activity_log: [], stammtisch_access: [], push_tokens: [] };
  gruppen.forEach((g, i) => {
    const id = g.id ?? `g${i}`;
    r.stammtische.push({ id, name: g.name, created_at: vor(g.alter) });
    for (let n = 0; n < (g.profile ?? 1); n++) r.members.push({ id: `${id}-m${n}`, stammtisch_id: id, created_at: vor(g.alter) });
    for (const t of g.log ?? []) {
      r.activity_log.push({ stammtisch_id: id, actor_member_id: `${id}-m0`, action_type: "termin_zusage", created_at: vor(t) });
    }
    if (g.push != null) r.push_tokens.push({ member_id: `${id}-m0`, updated_at: vor(g.push) });
    if (g.datum) r.termine.push({ stammtisch_id: id, datum: g.datum, created_at: vor(g.alter), started_at: null, ended_at: null });
  });
  return r;
}
const eine = (g) => werteAus(roh(g), { jetzt: JETZT }).gruppen[0];

test("Demo für die App-Prüfung wird nie zum Löschen vorgeschlagen", () => {
  const g = eine({ id: DEMO_ID, name: "Stammtisch Demo", alter: 300 });
  assert.equal(g.empfehlung, null);
  assert.equal(g.status, "demo");
});

test("Testgruppen: löschen erst nach der Frist", () => {
  assert.equal(eine({ name: "TestClub", alter: 31, profile: 2 }).empfehlung, "loeschen");
  assert.equal(eine({ name: "TestClub", alter: 3 }).empfehlung, null);
});

test("Echte Runde mit mehreren Profilen wird höchstens zum Prüfen vorgeschlagen", () => {
  assert.equal(eine({ name: "Runde", alter: 139, profile: 3 }).empfehlung, "pruefen");
});

test("Allein und still: nach 60 Tagen löschen, mit geplantem Termin nicht", () => {
  assert.equal(eine({ name: "Solo", alter: 61 }).empfehlung, "loeschen");
  assert.equal(eine({ name: "Solo", alter: 45 }).empfehlung, null);
  assert.equal(eine({ name: "Solo", alter: 61, datum: "2027-01-05" }).empfehlung, null);
});

test("Push zählt als Lebenszeichen, auch ohne Eintrag im activity_log", () => {
  const g = eine({ name: "Leise", alter: 120, profile: 11, push: 11 });
  assert.equal(g.ruhig, 11);
  assert.equal(g.status, "ruhig");
  assert.equal(g.empfehlung, null);
});

test("Doppelt angelegt: die kleinere Gruppe wird markiert, nicht die genutzte", () => {
  const { gruppen } = werteAus(
    roh({ name: "Blaue © Runde", alter: 41 }, { name: "Blaue Runde", alter: 38, profile: 14, log: [8] }),
    { jetzt: JETZT },
  );
  assert.equal(gruppen.find((g) => g.name === "Blaue © Runde").empfehlung, "pruefen");
  assert.equal(gruppen.find((g) => g.name === "Blaue Runde").empfehlung, null);
});

test("Kennzahlen lassen Tests und Demo weg, eigene Runde auf Wunsch", () => {
  const r = roh(
    { id: EIGENE_ID, name: "die_hellen", alter: 168, profile: 11, log: [1, 40] },
    { name: "Kegelclub", alter: 3, profile: 5, log: [2] },
    { name: "test1", alter: 5, profile: 2, log: [1] },
    { id: DEMO_ID, name: "Demo", alter: 80, profile: 8, log: [1] },
  );
  const mit = werteAus(r, { jetzt: JETZT });
  assert.deepEqual([mit.basis, mit.jetzt28.aktiv, mit.davor28.aktiv, mit.jetzt28.neu], [2, 2, 1, 1]);
  const ohne = werteAus(r, { jetzt: JETZT, ohneEigene: true });
  assert.deepEqual([ohne.basis, ohne.jetzt28.aktiv], [1, 1]);
});

test("Leere Datenbank stürzt nicht ab", () => {
  const e = werteAus(roh(), { jetzt: JETZT });
  assert.equal(e.basis, 0);
  assert.equal(e.groesste, null);
});
