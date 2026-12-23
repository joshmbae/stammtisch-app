import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import {
  KassenEintrag,
  MemberProfile,
  Protokoll,
  Spiel,
  SpielEreignisTyp,
  SpielLog,
  StammtischTermin,
  StammtischVerordnung,
  StrafKategorieDef,
  StrafLog,
  VerspätungLog,
} from "../types";
import {
  addSpielLog,
  addStrafLog,
  addVerspätungLog,
  deleteSpielLog,
  deleteStrafLog,
  deleteTermin,
  bilderLoeschen,
  deleteVerspätungLog,
  fetchAgenda,
  loadAgenda,
  loadAllSpielLogs,
  loadAllStrafLogs,
  loadAllVerspätungLogs,
  loadEreignisTypen,
  loadKasse,
  loadMembers,
  loadProtokoll,
  loadAlleSpiele,
  loadStrafKategorien,
  loadTermine,
  loadVerordnung,
  logActivity,
  saveAgenda,
  setAnwesenheitAll,
  setRsvpStatus,
  setRsvpStatusMehrere,
  toggleAnwesenheit,
  updateTermin,
  uploadTerminBild,
} from "./storage";
import { supabase } from "./supabase";
import { dedupeInsert, patchById, removeByIdEverywhere, subscribeToTerminChanges } from "./realtime";
import { setStrafeBeglichen, setStrafenBeglichen } from "./strafenActions";
import { AgendaPunkt, agendaPunkte, agendaText as alsAgendaText } from "./agenda";
import { formatWochentagDatum, plusTage, tageZwischen, toLocalIsoDate } from "./date";
import { displayName } from "./format";
import { sendErinnerungPush } from "./push";
import { terminPhase } from "./terminPhase";
import { useScreenLoad } from "./useScreenLoad";
import { useSession } from "../contexts/SessionContext";

export type RsvpStatus = "ja" | "nein" | null;

/** Felder aus dem Bearbeiten-Formular. Leere Felder werden gelöscht. */
export interface TerminEdit {
  titel?: string;
  datum: string;
  startZeit?: string;
  endZeit?: string;
  ort?: string;
  notizen?: string;
}

type ProMitglied<T> = Record<string, T[]>;

function nachMitglied<T extends { memberId: string }>(logs: T[], memberIds: string[]): ProMitglied<T> {
  const map: ProMitglied<T> = {};
  for (const id of memberIds) map[id] = [];
  for (const l of logs) (map[l.memberId] ??= []).push(l);
  return map;
}

/**
 * Alles, was ein Termin-Abend an Daten und Aktionen braucht: Laden, Live-Abgleich
 * über Realtime (solange der Screen sichtbar ist) und die Handler für Zusage,
 * Anwesenheit, Verspätung, Strafen, Spiel, Foto, Bearbeiten und Agenda.
 * Die Ansichten (Vorher, Live, Danach) sind damit reine Darstellung.
 */
export function useTerminAbend(id: string) {
  const { activeMemberId } = useSession();

  const [termin, setTermin] = useState<StammtischTermin | null>(null);
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [verordnung, setVerordnung] = useState<StammtischVerordnung>({ name: "Mein Stammtisch", regeln: [] });
  const [protokoll, setProtokoll] = useState<Protokoll | null>(null);
  const [agendaText, setAgendaText] = useState("");
  const [strafKategorien, setStrafKategorien] = useState<StrafKategorieDef[]>([]);
  const [verspätungMap, setVerspätungMap] = useState<ProMitglied<VerspätungLog>>({});
  const [strafMap, setStrafMap] = useState<ProMitglied<StrafLog>>({});
  const [spielLogMap, setSpielLogMap] = useState<ProMitglied<SpielLog>>({});
  const [aktivesSpiel, setAktivesSpiel] = useState<Spiel | null>(null);
  const [ereignisTypen, setEreignisTypen] = useState<SpielEreignisTyp[]>([]);
  // Strichliste (Bier, Kurze, …): immer aktiv, eigene Striche getrennt vom Spiel.
  const [strichliste, setStrichliste] = useState<Spiel | null>(null);
  const [strichEintraege, setStrichEintraege] = useState<SpielEreignisTyp[]>([]);
  const [strichLogMap, setStrichLogMap] = useState<ProMitglied<SpielLog>>({});
  const strichlisteRef = useRef<Spiel | null>(null);
  useEffect(() => { strichlisteRef.current = strichliste; }, [strichliste]);
  const [uploadingBild, setUploadingBild] = useState(false);
  /** Stammtischrechnung zu diesem Abend (einer zahlt für alle), falls erfasst. */
  const [rechnung, setRechnung] = useState<KassenEintrag | null>(null);

  // Realtime-Callbacks laufen außerhalb des Render-Zyklus und brauchen das aktuelle Spiel.
  const aktivesSpielRef = useRef<Spiel | null>(null);
  useEffect(() => { aktivesSpielRef.current = aktivesSpiel; }, [aktivesSpiel]);

  async function load() {
    const [termine, ms, v, kats] = await Promise.all([loadTermine(), loadMembers(), loadVerordnung(), loadStrafKategorien()]);
    const t = termine.find((x) => x.id === id) ?? null;
    setTermin(t);
    setMembers(ms);
    setVerordnung(v);
    setStrafKategorien(kats);
    if (!t || ms.length === 0) return;

    let spiel: Spiel | null = null;
    let typen: SpielEreignisTyp[] = [];
    const memberIds = ms.map((m) => m.id);
    const [proto, agenda, alleSpiele, vLogs, spLogs, stLogs, kasse] = await Promise.all([
      loadProtokoll(t.id),
      loadAgenda(t.id),
      loadAlleSpiele(),
      loadAllVerspätungLogs(memberIds),
      loadAllSpielLogs(memberIds),
      loadAllStrafLogs(memberIds),
      loadKasse(),
    ]);
    // Ein vergangener Abend zeigt das Spiel, das damals gespielt wurde – nicht das heute aktive.
    let spielId = v.aktivesSpielId;
    if (terminPhase(t, new Date(), v.stammtischzeit) === "danach") {
      const proSpiel = new Map<string, number>();
      for (const l of spLogs) {
        if (l.terminId !== t.id || !alleSpiele.some((s) => s.id === l.spielId && s.art !== "strichliste")) continue;
        proSpiel.set(l.spielId, (proSpiel.get(l.spielId) ?? 0) + 1);
      }
      spielId = [...proSpiel.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? spielId;
    }
    if (spielId) {
      spiel = alleSpiele.find((s) => s.id === spielId && s.art !== "strichliste") ?? null;
      if (spiel) typen = await loadEreignisTypen(spiel.id);
    }
    const strich = alleSpiele.find((s) => s.art === "strichliste") ?? null;
    const strichTypen = strich ? await loadEreignisTypen(strich.id) : [];
    setRechnung(kasse.find((e) => e.typ === "abendkosten" && e.terminId === t.id) ?? null);
    setProtokoll(proto);
    setAgendaText(agenda);
    setAktivesSpiel(spiel);
    setEreignisTypen(typen);
    setVerspätungMap(nachMitglied(vLogs.filter((l) => l.terminId === t.id), memberIds));
    setSpielLogMap(nachMitglied(spLogs.filter((l) => l.terminId === t.id && !!spiel && l.spielId === spiel.id), memberIds));
    setStrichliste(strich);
    setStrichEintraege(strichTypen);
    setStrichLogMap(nachMitglied(spLogs.filter((l) => l.terminId === t.id && !!strich && l.spielId === strich.id), memberIds));
    setStrafMap(nachMitglied(stLogs.filter((l) => l.terminId === t.id), memberIds));
  }

  const screen = useScreenLoad(load, [id]);

  useFocusEffect(
    useCallback(() => {
      let hadDropped = false;
      const channel = subscribeToTerminChanges(
        id,
        {
          onSpielLogInsert: (log) => {
            if (strichlisteRef.current && log.spielId === strichlisteRef.current.id) {
              setStrichLogMap((prev) => dedupeInsert(prev, log, log.memberId));
              return;
            }
            if (aktivesSpielRef.current && log.spielId !== aktivesSpielRef.current.id) return;
            setSpielLogMap((prev) => dedupeInsert(prev, log, log.memberId));
          },
          onSpielLogDelete: (logId) => {
            setSpielLogMap((prev) => removeByIdEverywhere(prev, logId));
            setStrichLogMap((prev) => removeByIdEverywhere(prev, logId));
          },
          onStrafLogInsert: (log) => setStrafMap((prev) => dedupeInsert(prev, log, log.memberId)),
          onStrafLogUpdate: (log) => setStrafMap((prev) => patchById(prev, log, log.memberId)),
          onStrafLogDelete: (logId) => setStrafMap((prev) => removeByIdEverywhere(prev, logId)),
          onVerspätungInsert: (log) => setVerspätungMap((prev) => dedupeInsert(prev, log, log.memberId)),
          onVerspätungDelete: (logId) => setVerspätungMap((prev) => removeByIdEverywhere(prev, logId)),
          onTerminUpdate: (t, agenda) => {
            setTermin((prev) => (prev ? { ...prev, ...t } : t));
            if (agenda !== undefined) setAgendaText(agenda);
          },
        },
        (status) => {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            hadDropped = true;
          } else if (status === "SUBSCRIBED" && hadDropped) {
            hadDropped = false;
            load().catch(() => { /* nächster Pull-to-Refresh holt es nach */ });
          }
        }
      );
      return () => { supabase.removeChannel(channel); };
    }, [id])
  );

  async function frischerTermin() {
    const fresh = (await loadTermine()).find((t) => t.id === id) ?? null;
    if (fresh) setTermin(fresh);
  }

  const actor = activeMemberId ?? undefined;

  // ── Zusage & Anwesenheit ──────────────────────────────────────────────────

  async function rsvp(status: RsvpStatus, grund?: string) {
    if (!termin || !activeMemberId) return;
    await setRsvpStatus(termin.id, activeMemberId, status, grund);
    await frischerTermin();
    if (status === "ja" || status === "nein") {
      await logActivity({
        actorMemberId: activeMemberId,
        subjectMemberId: activeMemberId,
        actionType: status === "ja" ? "termin_zusage" : "termin_absage",
        terminId: termin.id,
        meta: { terminDatum: termin.datum, terminTitel: termin.titel, terminArt: termin.art },
      });
    }
  }

  /**
   * Zu-/Absagen für andere (Admin, siehe ZusagenSheet). In der Chronik steht
   * jede Antwort mit „eingetragen von“; eine Mitteilung bekommt nur die
   * betroffene Person – sonst klingelte es bei allen einmal pro Eintrag.
   */
  async function rsvpFuerAndere(aenderungen: { memberId: string; status: RsvpStatus }[]) {
    if (!termin || !activeMemberId || aenderungen.length === 0) return;
    await setRsvpStatusMehrere(termin.id, aenderungen);
    // Gespeichert ist es ab hier; scheitert nur das Nachladen, ist das kein Fehler der Eingabe.
    await frischerTermin().catch(() => {});
    const ich = members.find((m) => m.id === activeMemberId);
    const was = termin.titel ?? (termin.art === "stammtisch" ? "Stammtisch" : "Veranstaltung");
    for (const { memberId, status } of aenderungen) {
      if (!status) continue;
      await logActivity({
        actorMemberId: activeMemberId,
        subjectMemberId: memberId,
        actionType: status === "ja" ? "termin_zusage" : "termin_absage",
        terminId: termin.id,
        meta: { terminDatum: termin.datum, terminTitel: termin.titel, terminArt: termin.art },
      }, { ohnePush: true });
      sendErinnerungPush(memberId, {
        title: `${ich ? displayName(ich) : "Die Runde"} hat für dich ${status === "ja" ? "zugesagt" : "abgesagt"}`,
        body: `${was} am ${formatWochentagDatum(new Date(`${termin.datum}T00:00:00`))}. Stimmt nicht? Dann ändere es in der App.`,
        subtitle: verordnung.name || undefined,
        url: `/termin/${termin.id}`,
        terminId: termin.id,
      });
    }
  }

  async function anwesenheitUmschalten(memberId: string) {
    if (!termin) return;
    const updated = await toggleAnwesenheit(termin.id, memberId);
    setTermin((prev) => (prev ? { ...prev, anwesenheit: updated } : prev));
  }

  /** Live: jemand ist da bzw. doch nicht (für jedes Mitglied, nicht nur sich selbst). */
  async function anwesenheitSetzen(memberId: string, da: boolean) {
    if (!termin) return;
    setTermin((prev) => prev ? {
      ...prev,
      anwesenheit: da ? [...(prev.anwesenheit ?? []).filter((x) => x !== memberId), memberId] : (prev.anwesenheit ?? []).filter((x) => x !== memberId),
      absagen: (prev.absagen ?? []).filter((x) => x !== memberId),
    } : prev);
    try {
      await setRsvpStatus(termin.id, memberId, da ? "ja" : null);
    } finally {
      await frischerTermin();
    }
  }

  async function alleAnwesend() {
    if (!termin) return;
    const alle = (termin.anwesenheit ?? []).length === members.length;
    const updated = alle ? [] : members.map((m) => m.id);
    await setAnwesenheitAll(termin.id, updated);
    setTermin((prev) => (prev ? { ...prev, anwesenheit: updated } : prev));
  }

  async function verspätungEintragen(memberId: string, minuten: number, grund?: string) {
    if (!termin) return;
    const log = await addVerspätungLog(memberId, {
      datum: new Date().toISOString(),
      minutenVerspätet: minuten,
      grund,
      terminId: termin.id,
    });
    setVerspätungMap((prev) => dedupeInsert(prev, log, memberId));
  }

  async function verspätungLöschen(memberId: string, logId: string) {
    await deleteVerspätungLog(memberId, logId);
    setVerspätungMap((prev) => removeByIdEverywhere(prev, logId));
  }

  // ── Spiel ─────────────────────────────────────────────────────────────────

  async function spielEreignisEintragen(memberId: string, ereignisTypId: string) {
    if (!termin || !aktivesSpiel) return;
    const typ = ereignisTypen.find((e) => e.id === ereignisTypId);
    if (!typ) return;

    // Ereignisse mit Strafe (z. B. „Verloren") legen die Strafe gleich mit an –
    // nicht, wenn der Stammtisch Strafen ausgeschaltet hat.
    let strafLogId: string | undefined;
    let chronikStrafe: (() => Promise<void>) | undefined;
    if (typ.strafKategorie && verordnung.tabStrafenAktiv !== false) {
      const strafLog = await addStrafLog(memberId, {
        kategorie: typ.strafKategorie,
        betrag: typ.strafBetrag ?? 0,
        terminId: termin.id,
        loggedAt: new Date().toISOString(),
        beglichen: false,
      });
      strafLogId = strafLog.id;
      setStrafMap((prev) => dedupeInsert(prev, strafLog, memberId));
      chronikStrafe = () => logActivity({
        actorMemberId: actor,
        subjectMemberId: memberId,
        actionType: "straf_log_created",
        terminId: termin.id,
        refId: strafLog.id,
        meta: { kategorie: strafLog.kategorie, betrag: strafLog.betrag },
      });
    }

    let log: SpielLog;
    try {
      log = await addSpielLog(memberId, {
        spielId: aktivesSpiel.id,
        ereignisTypId,
        terminId: termin.id,
        strafLogId,
        loggedAt: new Date().toISOString(),
      });
    } catch (e) {
      // Strafe ohne Spiel-Eintrag zurücknehmen, sonst bucht der nächste Versuch eine zweite.
      if (strafLogId) {
        const id = strafLogId;
        await deleteStrafLog(memberId, id)
          .then(() => setStrafMap((prev) => removeByIdEverywhere(prev, id)))
          .catch(() => {});
      }
      throw e;
    }
    setSpielLogMap((prev) => dedupeInsert(prev, log, memberId));
    await chronikStrafe?.();
    await logActivity({
      actorMemberId: actor,
      subjectMemberId: memberId,
      actionType: "spiel_log_created",
      terminId: termin.id,
      refId: log.id,
      meta: { spielName: aktivesSpiel.name, spielEmoji: aktivesSpiel.emoji, ereignisLabel: typ.label, ereignisEmoji: typ.emoji },
    });
  }

  async function spielEreignisLöschen(memberId: string, logId: string) {
    const log = (spielLogMap[memberId] ?? []).find((l) => l.id === logId);
    const typ = ereignisTypen.find((e) => e.id === log?.ereignisTypId);
    await deleteSpielLog(memberId, logId);
    setSpielLogMap((prev) => removeByIdEverywhere(prev, logId));

    if (log?.strafLogId) {
      await deleteStrafLog(memberId, log.strafLogId);
      setStrafMap((prev) => removeByIdEverywhere(prev, log.strafLogId!));
      await logActivity({
        actorMemberId: actor,
        subjectMemberId: memberId,
        actionType: "straf_log_deleted",
        terminId: termin?.id,
        refId: log.strafLogId,
        meta: { kategorie: typ?.strafKategorie, betrag: typ?.strafBetrag ?? 0 },
      });
    }
    await logActivity({
      actorMemberId: actor,
      subjectMemberId: memberId,
      actionType: "spiel_log_deleted",
      terminId: termin?.id,
      refId: logId,
      meta: { spielName: aktivesSpiel?.name, spielEmoji: aktivesSpiel?.emoji, ereignisLabel: typ?.label, ereignisEmoji: typ?.emoji },
    });
  }

  // ── Strichliste ───────────────────────────────────────────────────────────
  // Bewusst ohne Aktivitätsprotokoll: jeder Strich eine Chronik-Zeile (und Push) wäre zu viel.

  async function strichEintragen(memberId: string, eintragId: string) {
    if (!termin || !strichliste) return;
    const log = await addSpielLog(memberId, {
      spielId: strichliste.id,
      ereignisTypId: eintragId,
      terminId: termin.id,
      loggedAt: new Date().toISOString(),
    });
    setStrichLogMap((prev) => dedupeInsert(prev, log, memberId));
  }

  async function strichLöschen(memberId: string, logId: string) {
    await deleteSpielLog(memberId, logId);
    setStrichLogMap((prev) => removeByIdEverywhere(prev, logId));
  }

  // ── Strafen ───────────────────────────────────────────────────────────────

  /** Trägt eine Strafe ein und gibt den neuen Eintrag zurück (z. B. für „Rückgängig"). */
  async function strafeEintragen(memberId: string, kategorie: StrafKategorieDef, betrag: number, notiz?: string): Promise<StrafLog | undefined> {
    if (!termin) return undefined;
    const log = await addStrafLog(memberId, {
      kategorie: kategorie.id,
      betrag,
      notiz,
      terminId: termin.id,
      loggedAt: new Date().toISOString(),
      beglichen: false,
    });
    setStrafMap((prev) => dedupeInsert(prev, log, memberId));
    await logActivity({
      actorMemberId: actor,
      subjectMemberId: memberId,
      actionType: "straf_log_created",
      terminId: termin.id,
      refId: log.id,
      meta: { kategorie: log.kategorie, betrag: log.betrag, notiz: log.notiz },
    });
    return log;
  }

  async function strafeBeglichenUmschalten(memberId: string, logId: string) {
    const log = (strafMap[memberId] ?? []).find((l) => l.id === logId);
    if (!log) return;
    const next = !log.beglichen;
    await setStrafeBeglichen(log, next, {
      memberName: members.find((m) => m.id === memberId)?.name,
      kategorieLabel: strafKategorien.find((k) => k.id === log.kategorie)?.label,
      actorMemberId: activeMemberId,
    });
    setStrafMap((prev) => patchById(prev, { ...log, beglichen: next }, memberId));
  }

  /** Eigene offene Strafen dieses Abends auf einmal begleichen – eine Chronik-Meldung für alle. */
  async function meineStrafenBegleichen(logs: StrafLog[]) {
    if (!activeMemberId || logs.length === 0) return;
    await setStrafenBeglichen(logs, {
      memberName: members.find((m) => m.id === activeMemberId)?.name,
      kategorieLabel: (log) => strafKategorien.find((k) => k.id === log.kategorie)?.label,
      actorMemberId: activeMemberId,
      terminId: termin?.id,
    });
    setStrafMap((prev) => {
      let next = prev;
      for (const log of logs) if (log.terminId === termin?.id) next = patchById<StrafLog>(next, { ...log, beglichen: true }, log.memberId);
      return next;
    });
  }

  async function strafeLöschen(memberId: string, logId: string) {
    const log = (strafMap[memberId] ?? []).find((l) => l.id === logId);
    await deleteStrafLog(memberId, logId);
    setStrafMap((prev) => removeByIdEverywhere(prev, logId));
    await logActivity({
      actorMemberId: actor,
      subjectMemberId: memberId,
      actionType: "straf_log_deleted",
      terminId: termin?.id,
      refId: logId,
      meta: { kategorie: log?.kategorie, betrag: log?.betrag ?? 0 },
    });
  }

  // ── Termin selbst ─────────────────────────────────────────────────────────

  async function bildHochladen(localUri: string) {
    if (!termin) return;
    setUploadingBild(true);
    try {
      const alt = termin.bildUrl;
      const url = await uploadTerminBild(termin.id, localUri);
      await updateTermin(termin.id, { bildUrl: url });
      setTermin((prev) => (prev ? { ...prev, bildUrl: url } : prev));
      await bilderLoeschen([alt]);
    } finally {
      setUploadingBild(false);
    }
  }

  async function bildEntfernen() {
    if (!termin) return;
    const alt = termin.bildUrl;
    await updateTermin(termin.id, { bildUrl: undefined });
    setTermin((prev) => (prev ? { ...prev, bildUrl: undefined } : prev));
    await bilderLoeschen([alt]);
  }

  async function speichern(edit: TerminEdit) {
    if (!termin) return;
    const verlegt = edit.datum !== termin.datum || edit.startZeit !== termin.startZeit;
    const andererTag = edit.datum !== termin.datum;
    await updateTermin(termin.id, {
      titel: edit.titel,
      datum: edit.datum,
      // Mehrtägig: das Ende wandert mit, sonst läge es vor dem Beginn und der Termin gälte als vorbei.
      ...(andererTag && termin.datumBis ? { datumBis: plusTage(edit.datum, Math.max(0, tageZwischen(termin.datum, termin.datumBis))) } : {}),
      // Auf heute oder später verlegt: ein früheres „Abend starten/beenden“ gilt für den neuen Tag nicht.
      ...(andererTag && edit.datum >= toLocalIsoDate(new Date()) ? { aktiv: false, startedAt: undefined, endedAt: undefined } : {}),
      startZeit: edit.startZeit,
      endZeit: edit.endZeit,
      ort: edit.ort,
      notizen: edit.notizen,
    });
    if (verlegt) {
      await logActivity({
        actorMemberId: actor,
        actionType: "termin_verlegt",
        terminId: termin.id,
        meta: { terminDatum: edit.datum, terminTitel: edit.titel || termin.titel, terminArt: termin.art, altDatum: termin.datum },
      });
    }
    await frischerTermin();
  }

  async function löschen() {
    if (!termin) return;
    await deleteTermin(termin.id);
  }

  /** Agenda ändern: auf dem Stand vom Server, damit Punkte von anderen erhalten bleiben. */
  async function agendaAendern(aendern: (punkte: AgendaPunkt[]) => AgendaPunkt[]) {
    const text = alsAgendaText(aendern(agendaPunkte(await fetchAgenda(id))));
    await saveAgenda(id, text);
    setAgendaText(text);
  }

  /** Abend vorzeitig bzw. ohne hinterlegte Uhrzeit starten. */
  async function abendStarten() {
    if (!termin) return;
    const startedAt = new Date().toISOString();
    await updateTermin(termin.id, { aktiv: true, startedAt, endedAt: undefined });
    setTermin((prev) => (prev ? { ...prev, aktiv: true, startedAt, endedAt: undefined } : prev));
  }

  async function abendBeenden() {
    if (!termin) return;
    const endedAt = new Date().toISOString();
    await updateTermin(termin.id, { aktiv: false, endedAt });
    setTermin((prev) => (prev ? { ...prev, aktiv: false, endedAt } : prev));
  }

  return {
    ...screen,
    reload: load,
    activeMemberId,
    termin, members, verordnung, protokoll, agendaText, strafKategorien,
    verspätungMap, strafMap, spielLogMap, aktivesSpiel, ereignisTypen, uploadingBild, rechnung,
    strichliste, strichEintraege, strichLogMap, strichEintragen, strichLöschen,
    rsvp, rsvpFuerAndere, anwesenheitUmschalten, anwesenheitSetzen, alleAnwesend, verspätungEintragen, verspätungLöschen,
    spielEreignisEintragen, spielEreignisLöschen,
    strafeEintragen, strafeBeglichenUmschalten, strafeLöschen, meineStrafenBegleichen,
    bildHochladen, bildEntfernen, speichern, löschen, agendaAendern, abendStarten, abendBeenden,
  };
}

export type TerminAbend = ReturnType<typeof useTerminAbend>;
