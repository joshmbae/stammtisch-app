import { StammtischTermin } from "../types";
import { uhrzeitAusText } from "./date";

/**
 * In welcher Phase ist ein Termin? Wird aus der Uhrzeit berechnet, nicht
 * gespeichert: Zur Startzeit wird ein Abend von selbst „live", um 4 Uhr am
 * Folgetag ist er von selbst vorbei. Gespeichert wird nur, was jemand aktiv
 * tut („Abend starten" → startedAt, „Abend beenden" → endedAt).
 */
export type TerminPhase = "vorher" | "live" | "danach";

function amTag(iso: string, zeit: string): Date | null {
  const z = uhrzeitAusText(zeit);
  if (!z) return null;
  const d = new Date(`${iso}T00:00:00`);
  d.setHours(z.stunde, z.minute, 0, 0);
  return d;
}

/** Beginn: tatsächlich gestartet, sonst geplante Uhrzeit, sonst die Stammtischzeit. */
export function terminStart(t: StammtischTermin, stammtischzeit?: string): Date | null {
  if (t.startedAt) return new Date(t.startedAt);
  const zeit = t.startZeit || stammtischzeit;
  return zeit ? amTag(t.datum, zeit) : null;
}

/** Spätestes Ende ohne „Abend beenden": 4 Uhr am Morgen nach dem (letzten) Tag. */
export function terminAutoEnde(t: StammtischTermin): Date {
  // Liegt „bis“ vor dem Beginn (Altbestand nach dem Verschieben), zählt der Beginn.
  const letzterTag = t.datumBis && t.datumBis > t.datum ? t.datumBis : t.datum;
  const d = new Date(`${letzterTag}T00:00:00`);
  d.setDate(d.getDate() + 1);
  d.setHours(4, 0, 0, 0);
  return d;
}

/** Wann der Abend vorbei war bzw. ist — für „danach"-Anzeigen. */
export function terminEnde(t: StammtischTermin): Date {
  return t.endedAt ? new Date(t.endedAt) : terminAutoEnde(t);
}

export function terminPhase(t: StammtischTermin, now: Date, stammtischzeit?: string): TerminPhase {
  if (t.endedAt && new Date(t.endedAt) <= now) return "danach";
  if (now >= terminAutoEnde(t)) return "danach";
  const start = terminStart(t, stammtischzeit);
  if (start && now >= start) return "live";
  return "vorher";
}

export type HomeHero =
  | { phase: "live"; termin: StammtischTermin }
  | { phase: "danach"; termin: StammtischTermin }
  | { phase: "vorher"; termin: StammtischTermin }
  | { phase: "leer" };

/** Welche Terminarten oben auf Home stehen. Standard: nur Stammtische. */
export type HomeArten = "stammtische" | "alle";
const zaehltFuerHome = (t: StammtischTermin, arten: HomeArten) =>
  t.art === "stammtisch" || (arten === "alle" && t.art === "veranstaltung");

/**
 * Welcher Termin oben auf Home steht: ein laufender Abend hat Vorrang, dann
 * der gerade vergangene (bis zum Ende des Folgetags), sonst der nächste.
 * Mit `arten = "alle"` zählen auch Veranstaltungen (keine Geburtstage).
 */
export function homeHero(termine: StammtischTermin[], now: Date, stammtischzeit?: string, arten: HomeArten = "stammtische"): HomeHero {
  const stammtische = termine.filter((t) => zaehltFuerHome(t, arten));
  const live = stammtische.find((t) => terminPhase(t, now, stammtischzeit) === "live");
  if (live) return { phase: "live", termin: live };

  const kuerzlich = stammtische
    .filter((t) => terminPhase(t, now, stammtischzeit) === "danach")
    .filter((t) => {
      const bis = terminEnde(t);
      const ende = new Date(bis);
      ende.setDate(ende.getDate() + 1);
      ende.setHours(23, 59, 59, 999);
      return now <= ende;
    })
    .sort((a, b) => terminEnde(b).getTime() - terminEnde(a).getTime())[0];
  if (kuerzlich) return { phase: "danach", termin: kuerzlich };

  const naechster = stammtische
    .filter((t) => terminPhase(t, now, stammtischzeit) === "vorher")
    .sort((a, b) => a.datum.localeCompare(b.datum) || (a.startZeit ?? "").localeCompare(b.startZeit ?? ""))[0];
  return naechster ? { phase: "vorher", termin: naechster } : { phase: "leer" };
}
