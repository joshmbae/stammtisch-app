import { supabase } from "./supabase";
import { sendActivityPush } from "./push";
import { withCache } from "./cache";
import { setzeStrafenAktiv } from "./strafenSchalter";
import { ZU_VIELE_VERSUCHE, istZuVieleVersuche } from "./pin";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  MemberProfile,
  VerspätungLog,
  StammtischVerordnung,
  StammtischTermin,
  Protokoll,
  KassenEintrag,
  StrafLog,
  StrafKategorieDef,
  ActivityActionType,
  ActivityLogEntry,
  Spiel,
  SpielEreignisTyp,
  SpielLog,
} from "../types";
import { kombiAvatarFarbe } from "../constants/design";

function nextId(): string {
  return Date.now().toString() + Math.random().toString(36).slice(2, 8);
}

// ─── Stammtisch (Multi-Tenant) ────────────────────────────────────────────────

/** Schlüssel der persistierten Stammtisch-Auswahl (siehe StammtischContext). */
export const STAMMTISCH_STORAGE_KEY = "st_active_stammtisch";

let cachedStammtischId: string | null = null;

/** Wird beim App-Start (bzw. bei Anlegen/Beitreten) von StammtischContext gesetzt. */
export function setActiveStammtischId(id: string): void {
  cachedStammtischId = id;
}

/** Setzt den In-Memory-Cache zurück (Tenant-Wechsel/-Löschung). */
export function clearActiveStammtischId(): void {
  cachedStammtischId = null;
}

export async function getStammtischId(): Promise<string> {
  if (cachedStammtischId) return cachedStammtischId;
  // Rückfall auf die persistierte Auswahl: der In-Memory-Cache kann leer sein,
  // obwohl längst ein Stammtisch gewählt ist (Fast Refresh, neu geladenes
  // Modul). Vorher schlug das als Entwicklermeldung bis in die Oberfläche durch.
  const stored = await AsyncStorage.getItem(STAMMTISCH_STORAGE_KEY);
  if (stored) {
    cachedStammtischId = stored;
    return stored;
  }
  throw new Error("Kein Stammtisch ausgewählt.");
}

/**
 * Fallback für bestehende Installationen: gibt die Id zurück, wenn die
 * `stammtische`-Tabelle genau eine Zeile hat (der Prod-Stand vor Multi-
 * Stammtisch-Unterstützung), sonst null. Trägt bei Treffer serverseitig
 * Zugriff für die aktuelle Auth-Session ein (RPC, siehe Migration).
 */
export async function getLegacySingleStammtischId(): Promise<string | null> {
  const { data, error } = await supabase.rpc("rpc_legacy_single_stammtisch_id");
  if (error || !data) return null;
  return data as string;
}

const BEITRITT_FEHLER = "Keine Verbindung zum Server. Prüf dein Netz und versuch's nochmal.";

/**
 * Prüft Name + (bereits gehashtes) Passwort serverseitig und trägt bei
 * Erfolg Zugriff für die aktuelle Auth-Session ein. Der Passwort-Hash
 * selbst verlässt die Datenbank nie.
 */
export async function findStammtischByName(
  name: string,
  passwordHash: string
): Promise<{ id: string; name: string } | null> {
  const { data, error } = await supabase.rpc("rpc_join_stammtisch", {
    p_name: name,
    p_password_hash: passwordHash,
  });
  if (istZuVieleVersuche(error)) throw new Error(ZU_VIELE_VERSUCHE);
  // Fehler (z. B. kein Netz) nicht als „falsches Passwort“ ausgeben.
  if (error) throw new Error(BEITRITT_FEHLER);
  if (!data || data.length === 0) return null;
  return { id: data[0].id, name: data[0].name };
}

// ─── Einladungscode & Passwort ────────────────────────────────────────────────

/** Beitreten per Einladungscode statt Name und Passwort. null = Code unbekannt. */
export async function joinPerCode(code: string): Promise<{ id: string; name: string } | null> {
  const { data, error } = await supabase.rpc("rpc_join_per_code", { p_code: code });
  if (istZuVieleVersuche(error)) throw new Error(ZU_VIELE_VERSUCHE);
  if (error) throw new Error(BEITRITT_FEHLER);
  if (!data || data.length === 0) return null;
  return { id: data[0].id, name: data[0].name };
}

/** Einladungscode des aktiven Stammtischs, z. B. „K7MP-Q4RX“. */
export async function loadEinladungscode(): Promise<string> {
  const stammtischId = await getStammtischId();
  const { data, error } = await supabase.rpc("rpc_einladungscode", { p_stammtisch_id: stammtischId });
  if (error || !data) throw error ?? new Error("Kein Einladungscode.");
  return data as string;
}

/** Neuer Einladungscode; der alte gilt danach nicht mehr. */
export async function einladungscodeErneuern(): Promise<string> {
  const stammtischId = await getStammtischId();
  const { data, error } = await supabase.rpc("rpc_einladungscode_erneuern", { p_stammtisch_id: stammtischId });
  if (error || !data) throw error ?? new Error("Code konnte nicht erneuert werden.");
  return data as string;
}

/** Name, mit dem man beitritt (Stammtisch-Tabelle) – Grundlage für den Passwort-Hash. */
export async function loadAnmeldename(): Promise<string> {
  const stammtischId = await getStammtischId();
  const { data, error } = await supabase.from("stammtische").select("name").eq("id", stammtischId).maybeSingle();
  if (error || !data) throw error ?? new Error("Stammtisch nicht gefunden.");
  return data.name as string;
}

/** Passwort ändern; der Hash entsteht wie beim Anlegen (hashStammtischPassword). */
export async function passwortAendern(passwordHash: string): Promise<void> {
  const stammtischId = await getStammtischId();
  const { error } = await supabase.rpc("rpc_passwort_aendern", { p_stammtisch_id: stammtischId, p_password_hash: passwordHash });
  if (error) throw error;
}

export async function createStammtisch(name: string, passwordHash: string, mitStrafen = true): Promise<{ id: string }> {
  const { data, error } = await supabase.rpc("rpc_create_stammtisch", {
    p_name: name,
    p_password_hash: passwordHash,
  });
  if (error?.code === "23505") {
    throw new Error("Dieser Stammtisch-Name ist schon vergeben.");
  }
  if (error || !data || data.length === 0) {
    throw new Error("Stammtisch konnte nicht angelegt werden: " + error?.message);
  }
  const stammtischId = data[0].id as string;
  await seedDefaultStrafKategorien(stammtischId);
  // Stammtisch-Daten gleich mit dem eingegebenen Namen anlegen, sonst stünde
  // überall der Platzhalter „Mein Stammtisch“. Fehler hier sind nicht fatal:
  // loadVerordnung fällt auf den Namen aus der Stammtisch-Tabelle zurück.
  await supabase.from("verordnung").upsert({
    stammtisch_id: stammtischId,
    name: name.trim(),
    regeln: [],
    rollen_optionen: ROLLEN_OPTIONEN_DEFAULT,
    tab_strafen_aktiv: mitStrafen,
  });
  setzeStrafenAktiv(stammtischId, mitStrafen);
  return { id: stammtischId };
}

/**
 * Legt für einen frisch erstellten Stammtisch die technisch nötige
 * "Sonstiges"-Kategorie plus ein paar neutrale Basics an. Kategorien für
 * Spiel-Ereignisse entstehen erst, wenn beim jeweiligen Spiel eine Strafe
 * aktiviert wird (siehe addSpielEreignisStrafKategorie) — keine geteilte
 * Sammelkategorie mehr. Hellen-spezifische Extras (Männl. Gast, gestaffelte
 * Verspätung, ...) bleiben bewusst außen vor — die stehen als Vorlage
 * bereit (STRAF_KATEGORIEN_VORLAGEN).
 */
async function seedDefaultStrafKategorien(stammtischId: string): Promise<void> {
  const defaults: { label: string; betrag: number; emoji: string; beschreibung?: string; istSystem: boolean; systemKey?: string }[] = [
    { label: "Sonstiges", betrag: 0, emoji: "💰", istSystem: true, systemKey: "sonstiges" },
    { label: "Fehlen (unentschuldigt)", betrag: 10, emoji: "🚫", istSystem: false },
    { label: "Zu spät", betrag: 5, emoji: "⏱️", istSystem: false },
  ];
  const rows = defaults.map((d, i) => ({
    id: nextId(),
    stammtisch_id: stammtischId,
    label: d.label,
    betrag: d.betrag,
    emoji: d.emoji,
    beschreibung: d.beschreibung ?? null,
    reihenfolge: i,
    ist_system: d.istSystem,
    system_key: d.systemKey ?? null,
  }));
  const { error } = await supabase.from("straf_kategorien").insert(rows);
  if (error) throw error;
}

/**
 * Prüft Zugriff + (bereits gehashtes) Passwort serverseitig und löscht bei
 * Erfolg den Stammtisch samt aller zugehörigen Daten unwiderruflich.
 * Gibt false zurück bei falschem Passwort oder fehlendem Zugriff.
 */
export async function deleteStammtisch(stammtischId: string, passwordHash: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("rpc_delete_stammtisch", {
    p_stammtisch_id: stammtischId,
    p_password_hash: passwordHash,
  });
  if (error) throw error;
  return data === true;
}

// ─── Member Profiles ──────────────────────────────────────────────────────────

function rowToMember(row: any): MemberProfile {
  return {
    id: row.id,
    name: row.name,
    spitzname: row.spitzname ?? undefined,
    mitgliedSeit: row.mitglied_seit,
    geburtsdatum: row.geburtsdatum ?? undefined,
    rollen: row.rollen ?? (row.rolle ? [row.rolle] : ["Mitglied"]),
    lieblingsgetraenk: row.lieblingsgetraenk ?? undefined,
    beruf: row.beruf ?? undefined,
    avatarColor: kombiAvatarFarbe(row.avatar_color),
    photoUri: row.photo_url ?? undefined,
    notizen: row.notizen ?? undefined,
    createdAt: row.created_at,
    pinHash: row.pin_hash ?? undefined,
    istAdmin: row.ist_admin ?? undefined,
    zahlungsLink: row.zahlungs_link ?? undefined,
  };
}

function memberToRow(m: MemberProfile, stammtischId: string) {
  return {
    id: m.id,
    stammtisch_id: stammtischId,
    name: m.name,
    spitzname: m.spitzname ?? null,
    mitglied_seit: m.mitgliedSeit,
    geburtsdatum: m.geburtsdatum ?? null,
    rolle: m.rollen[0],
    rollen: m.rollen,
    lieblingsgetraenk: m.lieblingsgetraenk ?? null,
    beruf: m.beruf ?? null,
    avatar_color: m.avatarColor,
    photo_url: m.photoUri ?? null,
    notizen: m.notizen ?? null,
    created_at: m.createdAt,
    pin_hash: m.pinHash ?? null,
    // Nur mitschicken, wenn bekannt: so speichert die App auch gegen ein Schema ohne die Spalte.
    ...(m.istAdmin !== undefined ? { ist_admin: m.istAdmin } : {}),
    ...(m.zahlungsLink !== undefined ? { zahlungs_link: m.zahlungsLink || null } : {}),
  };
}

export async function loadMembers(): Promise<MemberProfile[]> {
  const stammtischId = await getStammtischId();
  return withCache(`members_${stammtischId}`, async () => {
    const { data, error } = await supabase
      .from("members")
      .select("*")
      .eq("stammtisch_id", stammtischId)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return (data ?? []).map(rowToMember);
  });
}

/**
 * Legt genau ein Mitglied an. Bewusst nur diese eine Zeile: Früher wurde der
 * ganze Bestand geschrieben und alles gelöscht, was in der eigenen Liste
 * fehlte – legten sich zwei gleichzeitig an, verschwand eines der Profile.
 */
export async function addMember(member: MemberProfile): Promise<void> {
  const stammtischId = await getStammtischId();
  const { error } = await supabase.from("members").insert(memberToRow(member, stammtischId));
  if (error) throw error;
}

/** Speichert genau ein bestehendes Mitglied; alle anderen bleiben unberührt. */
export async function updateMember(member: MemberProfile): Promise<void> {
  const stammtischId = await getStammtischId();
  const { error } = await supabase.from("members").update(memberToRow(member, stammtischId)).eq("id", member.id);
  if (error) throw error;
}

export async function deleteMember(id: string): Promise<void> {
  const { data } = await supabase.from("members").select("photo_url").eq("id", id).maybeSingle();
  const { error } = await supabase.from("members").delete().eq("id", id);
  if (error) throw error;
  // Mit dem Profil geht auch das Profilfoto (Recht auf Löschung).
  await bilderLoeschen([data?.photo_url]);
}

/** Pfad im Bucket aus einer öffentlichen URL („…/object/public/avatars/<pfad>“). */
function bildPfad(url?: string | null): string | null {
  const m = url?.match(/\/object\/public\/avatars\/([^?]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

/**
 * Entfernt hochgeladene Bilder, die nicht mehr gebraucht werden (ersetzt,
 * entfernt oder mitsamt Profil/Termin/Stammtisch gelöscht). Scheitert das,
 * bleibt die eigentliche Aktion trotzdem gültig.
 */
export async function bilderLoeschen(urls: (string | null | undefined)[]): Promise<void> {
  const pfade = urls.map(bildPfad).filter((p): p is string => !!p);
  if (pfade.length === 0) return;
  try {
    await supabase.storage.from("avatars").remove(pfade);
  } catch {
    // s. o.
  }
}

/** Lädt ein lokales Bild hoch und gibt die öffentliche URL zurück. */
export async function uploadAvatar(memberId: string, localUri: string): Promise<string> {
  const response = await fetch(localUri);
  const arrayBuffer = await response.arrayBuffer();
  const ext = localUri.split(".").pop()?.split("?")[0] || "jpg";
  const path = `${memberId}_${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from("avatars").upload(path, arrayBuffer, {
    contentType: `image/${ext === "jpg" ? "jpeg" : ext}`,
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from("avatars").getPublicUrl(path);
  return data.publicUrl;
}

/** Lädt ein lokales Bild als Titelbild für einen Termin hoch und gibt die öffentliche URL zurück. */
export async function uploadTerminBild(terminId: string, localUri: string): Promise<string> {
  const response = await fetch(localUri);
  const arrayBuffer = await response.arrayBuffer();
  const ext = localUri.split(".").pop()?.split("?")[0] || "jpg";
  const path = `termin-bild_${terminId}_${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from("avatars").upload(path, arrayBuffer, {
    contentType: `image/${ext === "jpg" ? "jpeg" : ext}`,
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from("avatars").getPublicUrl(path);
  return data.publicUrl;
}

/** Lädt ein lokales Bild als Stammtisch-Logo hoch und gibt die öffentliche URL zurück. */
export async function uploadStammtischLogo(stammtischId: string, localUri: string): Promise<string> {
  const response = await fetch(localUri);
  const arrayBuffer = await response.arrayBuffer();
  const ext = localUri.split(".").pop()?.split("?")[0] || "jpg";
  const path = `stammtisch-logo_${stammtischId}_${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from("avatars").upload(path, arrayBuffer, {
    contentType: `image/${ext === "jpg" ? "jpeg" : ext}`,
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from("avatars").getPublicUrl(path);
  return data.publicUrl;
}

// ─── Stammtischverordnung ─────────────────────────────────────────────────────

function rowToVerordnung(row: any): StammtischVerordnung {
  return {
    name: row.name,
    logoUrl: row.logo_url ?? undefined,
    treffpunkt: row.treffpunkt ?? undefined,
    stammtischTag: row.stammtisch_tag ?? undefined,
    stammtischzeit: row.stammtischzeit ?? undefined,
    gruendungsjahr: row.gruendungsjahr ?? undefined,
    regeln: row.regeln ?? [],
    sonstiges: row.sonstiges ?? undefined,
    aktivesSpielId: row.aktives_spiel_id ?? undefined,
    rollenOptionen: row.rollen_optionen ?? undefined,
    tabStrafenAktiv: row.tab_strafen_aktiv ?? true,
    zahlungsLink: row.zahlungs_link ?? undefined,
    ranglistenRichtung: row.ranglisten_richtung ?? undefined,
  };
}

const ROLLEN_OPTIONEN_DEFAULT = ["Mitglied", "Kassenwart", "Schriftführer"];

export async function loadVerordnung(): Promise<StammtischVerordnung> {
  const stammtischId = await getStammtischId();
  const v: StammtischVerordnung = await withCache(`verordnung_${stammtischId}`, async () => {
    const { data, error } = await supabase
      .from("verordnung")
      .select("*")
      .eq("stammtisch_id", stammtischId)
      .maybeSingle();
    // Fehler werfen, damit der zuletzt bekannte Stand aus dem Cache kommt. Mit
    // Platzhaltern weiterzumachen hieße: das nächste Speichern überschreibt
    // Satzung, Logo und Einstellungen damit.
    if (error) throw error;
    if (!data) {
      // Noch keine Stammtisch-Daten (ältere Anlagen): wenigstens den Namen aus der Stammtisch-Tabelle zeigen.
      const { data: st } = await supabase.from("stammtische").select("name").eq("id", stammtischId).maybeSingle();
      return { name: st?.name || "Mein Stammtisch", regeln: [], rollenOptionen: ROLLEN_OPTIONEN_DEFAULT };
    }
    return rowToVerordnung(data);
  });
  // Strafen-Schalter für die ganze App nachziehen (utils/strafenSchalter.ts).
  setzeStrafenAktiv(stammtischId, v.tabStrafenAktiv !== false);
  return v;
}

export async function saveVerordnung(v: StammtischVerordnung): Promise<void> {
  const stammtischId = await getStammtischId();
  const { error } = await supabase.from("verordnung").upsert({
    stammtisch_id: stammtischId,
    name: v.name,
    logo_url: v.logoUrl ?? null,
    treffpunkt: v.treffpunkt ?? null,
    stammtisch_tag: v.stammtischTag ?? null,
    stammtischzeit: v.stammtischzeit ?? null,
    gruendungsjahr: v.gruendungsjahr ?? null,
    regeln: v.regeln ?? [],
    sonstiges: v.sonstiges ?? null,
    aktives_spiel_id: v.aktivesSpielId ?? null,
    rollen_optionen: v.rollenOptionen ?? ROLLEN_OPTIONEN_DEFAULT,
    tab_strafen_aktiv: v.tabStrafenAktiv ?? true,
    // Nur mitschicken, wenn gesetzt: so speichert die App auch gegen ein Schema ohne die Spalte.
    ...(v.zahlungsLink !== undefined ? { zahlungs_link: v.zahlungsLink || null } : {}),
  });
  if (error) throw error;
  setzeStrafenAktiv(stammtischId, v.tabStrafenAktiv !== false);
}

/**
 * Nur die Richtung einer Rangliste ändern (eigenes Update statt ganzer
 * Satzung, damit gleichzeitige Änderungen an anderen Feldern nicht verloren gehen).
 */
export async function saveRanglistenRichtung(key: string, richtung: "viel" | "wenig"): Promise<Record<string, "viel" | "wenig">> {
  const stammtischId = await getStammtischId();
  const { data, error } = await supabase.from("verordnung").select("ranglisten_richtung").eq("stammtisch_id", stammtischId).maybeSingle();
  if (error) throw error;
  const neu = { ...(data?.ranglisten_richtung ?? {}), [key]: richtung };
  const { error: e2 } = await supabase.from("verordnung").update({ ranglisten_richtung: neu }).eq("stammtisch_id", stammtischId);
  if (e2) throw e2;
  return neu;
}

// ─── Verspätungs-Logs ─────────────────────────────────────────────────────────

export function rowToVerspätungLog(row: any): VerspätungLog {
  return {
    id: row.id,
    memberId: row.member_id,
    terminId: row.termin_id ?? undefined,
    datum: row.datum,
    minutenVerspätet: row.minuten_verspaetet,
    grund: row.grund ?? undefined,
  };
}

export async function loadVerspätungLogs(memberId: string): Promise<VerspätungLog[]> {
  return withCache(`verspaetung_${memberId}`, async () => {
    const { data, error } = await supabase
      .from("verspaetung_logs")
      .select("*")
      .eq("member_id", memberId)
      .order("datum", { ascending: false });
    if (error) throw error;
    return (data ?? []).map(rowToVerspätungLog);
  });
}

/**
 * Lädt die Verspätungen aller übergebenen Mitglieder in einer einzigen Abfrage.
 * Gegenstück zu loadVerspätungLogs() für Screens, die ohnehin über alle
 * Mitglieder aggregieren — spart dort eine Abfrage pro Mitglied.
 */
export async function loadAllVerspätungLogs(memberIds: string[]): Promise<VerspätungLog[]> {
  if (memberIds.length === 0) return [];
  const stammtischId = await getStammtischId();
  return withCache(`verspaetung_all_${stammtischId}`, async () => {
    const { data, error } = await supabase
      .from("verspaetung_logs")
      .select("*")
      .in("member_id", memberIds)
      .order("datum", { ascending: false });
    if (error) throw error;
    return (data ?? []).map(rowToVerspätungLog);
  });
}

export async function saveVerspätungLogs(memberId: string, logs: VerspätungLog[]): Promise<void> {
  const { error: delError } = await supabase.from("verspaetung_logs").delete().eq("member_id", memberId);
  if (delError) throw delError;
  if (logs.length === 0) return;
  const rows = logs.map((l) => ({
    id: l.id,
    member_id: memberId,
    termin_id: l.terminId ?? null,
    datum: l.datum,
    minuten_verspaetet: l.minutenVerspätet,
    grund: l.grund ?? null,
  }));
  const { error } = await supabase.from("verspaetung_logs").insert(rows);
  if (error) throw error;
}

export async function addVerspätungLog(
  memberId: string,
  entry: Omit<VerspätungLog, "id" | "memberId">
): Promise<VerspätungLog> {
  const log: VerspätungLog = { ...entry, id: nextId(), memberId };
  const { error } = await supabase.from("verspaetung_logs").insert({
    id: log.id,
    member_id: memberId,
    termin_id: log.terminId ?? null,
    datum: log.datum,
    minuten_verspaetet: log.minutenVerspätet,
    grund: log.grund ?? null,
  });
  if (error) throw error;
  return log;
}

export async function deleteVerspätungLog(memberId: string, logId: string): Promise<void> {
  const { error } = await supabase.from("verspaetung_logs").delete().eq("id", logId);
  if (error) throw error;
}

// ─── Spiele ───────────────────────────────────────────────────────────────────

function rowToSpiel(row: any): Spiel {
  return {
    id: row.id,
    name: row.name,
    emoji: row.emoji ?? undefined,
    createdAt: row.created_at,
    art: row.art === "strichliste" ? "strichliste" : "spiel",
  };
}

/** Nur die Spiele – ohne die Strichliste (siehe loadAlleSpiele). */
export async function loadSpiele(): Promise<Spiel[]> {
  return (await loadAlleSpiele()).filter((s) => s.art !== "strichliste");
}

/** Spiele und die Strichliste (für Auswertungen und den Abend). */
export async function loadAlleSpiele(): Promise<Spiel[]> {
  const stammtischId = await getStammtischId();
  return withCache(`spiele_${stammtischId}`, async () => {
    const { data, error } = await supabase
      .from("spiele")
      .select("*")
      .eq("stammtisch_id", stammtischId)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return (data ?? []).map(rowToSpiel);
  });
}

export async function addSpiel(entry: Omit<Spiel, "id" | "createdAt">): Promise<Spiel> {
  const stammtischId = await getStammtischId();
  const spiel: Spiel = { ...entry, id: nextId(), createdAt: new Date().toISOString() };
  const { error } = await supabase.from("spiele").insert({
    id: spiel.id,
    stammtisch_id: stammtischId,
    name: spiel.name,
    emoji: spiel.emoji ?? null,
    created_at: spiel.createdAt,
    // Nur bei der Strichliste mitschicken: so geht das Anlegen von Spielen auch gegen ein Schema ohne die Spalte.
    ...(spiel.art === "strichliste" ? { art: "strichliste" } : {}),
  });
  if (error) throw error;
  return spiel;
}

// ─── Strichliste ──────────────────────────────────────────────────────────────

/** Die Strichliste mit ihren Einträgen; null, solange keine angelegt ist. */
export async function loadStrichliste(): Promise<{ spiel: Spiel; eintraege: SpielEreignisTyp[] } | null> {
  const spiel = (await loadAlleSpiele()).find((s) => s.art === "strichliste");
  if (!spiel) return null;
  return { spiel, eintraege: await loadEreignisTypen(spiel.id) };
}

/** Eintrag zur Strichliste hinzufügen; legt die Strichliste beim ersten Mal an. */
export async function strichEintragHinzufuegen(eintrag: { label: string; emoji?: string }): Promise<SpielEreignisTyp> {
  const vorhanden = await loadStrichliste();
  const spiel = vorhanden?.spiel ?? (await addSpiel({ name: "Strichliste", emoji: "✏️", art: "strichliste" }));
  const reihenfolge = Math.max(0, ...(vorhanden?.eintraege ?? []).map((e) => e.reihenfolge)) + 1;
  return addEreignisTyp(spiel.id, { label: eintrag.label, emoji: eintrag.emoji, reihenfolge });
}

export async function updateSpiel(id: string, partial: Partial<Spiel>): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (partial.name !== undefined) patch.name = partial.name;
  if (partial.emoji !== undefined) patch.emoji = partial.emoji ?? null;
  const { error } = await supabase.from("spiele").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deleteSpiel(id: string): Promise<void> {
  const { error } = await supabase.from("spiele").delete().eq("id", id);
  if (error) throw error;
}

function rowToSpielEreignisTyp(row: any): SpielEreignisTyp {
  return {
    id: row.id,
    spielId: row.spiel_id,
    label: row.label,
    emoji: row.emoji ?? undefined,
    reihenfolge: row.reihenfolge,
    strafKategorie: row.straf_kategorie ?? undefined,
    strafBetrag: row.straf_betrag != null ? Number(row.straf_betrag) : undefined,
  };
}

export async function loadEreignisTypen(spielId: string): Promise<SpielEreignisTyp[]> {
  return withCache(`ereignistypen_${spielId}`, async () => {
    const { data, error } = await supabase
      .from("spiel_ereignis_typen")
      .select("*")
      .eq("spiel_id", spielId)
      .order("reihenfolge", { ascending: true });
    if (error) throw error;
    return (data ?? []).map(rowToSpielEreignisTyp);
  });
}

/** Ereignistypen aller übergebenen Spiele in einer Abfrage statt einer pro Spiel. */
export async function loadAllEreignisTypen(spielIds: string[]): Promise<SpielEreignisTyp[]> {
  if (spielIds.length === 0) return [];
  const stammtischId = await getStammtischId();
  return withCache(`ereignistypen_all_${stammtischId}`, async () => {
    const { data, error } = await supabase
      .from("spiel_ereignis_typen")
      .select("*")
      .in("spiel_id", spielIds)
      .order("reihenfolge", { ascending: true });
    if (error) throw error;
    return (data ?? []).map(rowToSpielEreignisTyp);
  });
}

/**
 * Legt für einen Spiel-Ereignistyp mit aktivierter Strafe eine eigene,
 * nach ihm benannte Straf-Kategorie an (statt einer geteilten generischen
 * "Spiel-Ereignis"-Sammelkategorie) — so weisen Strafen im Aktivitätsprotokoll/
 * Feed immer auf das konkrete Ereignis hin (z. B. "Schock-Aus", nicht nur
 * "Spiel-Ereignis"), und unterschiedliche Ereignisse können unterschiedliche
 * Beträge haben ohne sich gegenseitig zu überschreiben.
 */
async function addSpielEreignisStrafKategorie(
  ereignisTypId: string,
  label: string,
  emoji: string | undefined,
  betrag: number
): Promise<StrafKategorieDef> {
  const stammtischId = await getStammtischId();
  const kat: StrafKategorieDef = {
    id: nextId(), label, betrag, emoji: emoji ?? "🎮",
    reihenfolge: 999, istSystem: true, spielEreignisTypId: ereignisTypId,
  };
  const { error } = await supabase.from("straf_kategorien").insert({
    id: kat.id,
    stammtisch_id: stammtischId,
    label: kat.label,
    betrag: kat.betrag,
    emoji: kat.emoji,
    reihenfolge: kat.reihenfolge,
    ist_system: true,
    spiel_ereignis_typ_id: ereignisTypId,
  });
  if (error) throw error;
  return kat;
}

export async function addEreignisTyp(
  spielId: string,
  entry: Omit<SpielEreignisTyp, "id" | "spielId" | "strafKategorie">
): Promise<SpielEreignisTyp> {
  const typ: SpielEreignisTyp = { ...entry, id: nextId(), spielId };
  // Erst den Typ, dann die Kategorie: die Kategorie verweist per Fremdschlüssel
  // (spiel_ereignis_typ_id) auf ihn und ließe sich vorher nicht anlegen.
  const { error } = await supabase.from("spiel_ereignis_typen").insert({
    id: typ.id,
    spiel_id: spielId,
    label: typ.label,
    emoji: typ.emoji ?? null,
    reihenfolge: typ.reihenfolge,
    straf_kategorie: null,
    straf_betrag: typ.strafBetrag ?? null,
  });
  if (error) throw error;
  if (entry.strafBetrag === undefined) return typ;
  const kat = await addSpielEreignisStrafKategorie(typ.id, typ.label, typ.emoji, entry.strafBetrag);
  const { error: linkError } = await supabase.from("spiel_ereignis_typen").update({ straf_kategorie: kat.id }).eq("id", typ.id);
  if (linkError) throw linkError;
  return { ...typ, strafKategorie: kat.id };
}

export async function updateEreignisTyp(id: string, partial: Partial<SpielEreignisTyp>): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (partial.label !== undefined) patch.label = partial.label;
  if (partial.emoji !== undefined) patch.emoji = partial.emoji ?? null;
  if (partial.reihenfolge !== undefined) patch.reihenfolge = partial.reihenfolge;

  // Verknüpfte Straf-Kategorie synchron halten (anlegen/aktualisieren/entfernen),
  // statt eine geteilte Kategorie zu referenzieren (siehe addSpielEreignisStrafKategorie).
  // "strafBetrag" in partial statt !== undefined, weil Aufrufer bewusst
  // { strafBetrag: undefined } schicken, um eine Strafe wieder zu deaktivieren —
  // das muss von "Feld gar nicht mitgeschickt" unterscheidbar bleiben.
  const strafBetragTouched = "strafBetrag" in partial;
  if (strafBetragTouched || partial.label !== undefined || partial.emoji !== undefined) {
    const { data: current, error: readError } = await supabase
      .from("spiel_ereignis_typen").select("*").eq("id", id).single();
    if (readError) throw readError;
    const neuBetrag = strafBetragTouched
      ? partial.strafBetrag
      : (current.straf_betrag != null ? Number(current.straf_betrag) : undefined);
    const neuLabel = partial.label ?? current.label;
    const neuEmoji = partial.emoji !== undefined ? partial.emoji : (current.emoji ?? undefined);

    if (neuBetrag === undefined) {
      if (current.straf_kategorie) {
        await supabase.from("straf_kategorien").delete().eq("id", current.straf_kategorie);
        patch.straf_kategorie = null;
      }
    } else if (current.straf_kategorie) {
      await updateStrafKategorie(current.straf_kategorie, { label: neuLabel, betrag: neuBetrag, emoji: neuEmoji });
    } else {
      const kat = await addSpielEreignisStrafKategorie(id, neuLabel, neuEmoji, neuBetrag);
      patch.straf_kategorie = kat.id;
    }
    if (strafBetragTouched) patch.straf_betrag = partial.strafBetrag ?? null;
  }

  const { error } = await supabase.from("spiel_ereignis_typen").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deleteEreignisTyp(id: string): Promise<void> {
  const { data: current } = await supabase.from("spiel_ereignis_typen").select("straf_kategorie").eq("id", id).single();
  if (current?.straf_kategorie) {
    await supabase.from("straf_kategorien").delete().eq("id", current.straf_kategorie);
  }
  const { error } = await supabase.from("spiel_ereignis_typen").delete().eq("id", id);
  if (error) throw error;
}

export function rowToSpielLog(row: any): SpielLog {
  return {
    id: row.id,
    memberId: row.member_id,
    spielId: row.spiel_id,
    ereignisTypId: row.ereignis_typ_id,
    terminId: row.termin_id ?? undefined,
    strafLogId: row.straf_log_id ?? undefined,
    loggedAt: row.logged_at,
  };
}

export async function loadSpielLogs(memberId: string): Promise<SpielLog[]> {
  return withCache(`spiellogs_${memberId}`, async () => {
    const { data, error } = await supabase
      .from("spiel_logs")
      .select("*")
      .eq("member_id", memberId)
      .order("logged_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map(rowToSpielLog);
  });
}

/** Spiel-Einträge aller übergebenen Mitglieder in einer einzigen Abfrage. */
export async function loadAllSpielLogs(memberIds: string[]): Promise<SpielLog[]> {
  if (memberIds.length === 0) return [];
  const stammtischId = await getStammtischId();
  return withCache(`spiellogs_all_${stammtischId}`, async () => {
    const { data, error } = await supabase
      .from("spiel_logs")
      .select("*")
      .in("member_id", memberIds)
      .order("logged_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map(rowToSpielLog);
  });
}

export async function addSpielLog(
  memberId: string,
  entry: Omit<SpielLog, "id" | "memberId">
): Promise<SpielLog> {
  const log: SpielLog = { ...entry, id: nextId(), memberId };
  const { error } = await supabase.from("spiel_logs").insert({
    id: log.id,
    member_id: memberId,
    spiel_id: log.spielId,
    ereignis_typ_id: log.ereignisTypId,
    termin_id: log.terminId ?? null,
    straf_log_id: log.strafLogId ?? null,
    logged_at: log.loggedAt,
  });
  if (error) throw error;
  return log;
}

export async function deleteSpielLog(memberId: string, logId: string): Promise<void> {
  const { error } = await supabase.from("spiel_logs").delete().eq("id", logId);
  if (error) throw error;
}

export async function instantiateSpielVorlage(vorlage: {
  name: string;
  emoji: string;
  ereignisTypen: { label: string; emoji: string; strafBetrag?: number }[];
}): Promise<Spiel> {
  const spiel = await addSpiel({ name: vorlage.name, emoji: vorlage.emoji });
  for (let i = 0; i < vorlage.ereignisTypen.length; i++) {
    const et = vorlage.ereignisTypen[i];
    await addEreignisTyp(spiel.id, {
      label: et.label,
      emoji: et.emoji,
      reihenfolge: i + 1,
      strafBetrag: et.strafBetrag,
    });
  }
  return spiel;
}

// ─── Stammtisch-Termine ───────────────────────────────────────────────────────

export function rowToTermin(row: any): StammtischTermin {
  return {
    id: row.id,
    art: row.art,
    titel: row.titel ?? undefined,
    datum: row.datum,
    datumBis: row.datum_bis ?? undefined,
    startZeit: row.start_zeit ?? undefined,
    endZeit: row.end_zeit ?? undefined,
    ort: row.ort ?? undefined,
    notizen: row.notizen ?? undefined,
    aktiv: row.aktiv,
    startedAt: row.started_at ?? undefined,
    endedAt: row.ended_at ?? undefined,
    createdAt: row.created_at,
    anwesenheit: row.anwesenheit ?? [],
    absagen: row.absagen ?? [],
    absageGruende: row.absage_gruende ?? {},
    bildUrl: row.bild_url ?? undefined,
  };
}

export async function loadTermine(): Promise<StammtischTermin[]> {
  const stammtischId = await getStammtischId();
  return withCache(`termine_${stammtischId}`, async () => {
    const { data, error } = await supabase
      .from("termine")
      .select("*")
      .eq("stammtisch_id", stammtischId)
      .order("datum", { ascending: true });
    if (error) throw error;
    return (data ?? []).map(rowToTermin);
  });
}

export async function saveTermine(termine: StammtischTermin[]): Promise<void> {
  const stammtischId = await getStammtischId();
  const rows = termine.map((t) => ({
    id: t.id,
    stammtisch_id: stammtischId,
    art: t.art,
    titel: t.titel ?? null,
    datum: t.datum,
    datum_bis: t.datumBis ?? null,
    start_zeit: t.startZeit ?? null,
    end_zeit: t.endZeit ?? null,
    ort: t.ort ?? null,
    notizen: t.notizen ?? null,
    aktiv: t.aktiv,
    started_at: t.startedAt ?? null,
    ended_at: t.endedAt ?? null,
    created_at: t.createdAt,
    anwesenheit: t.anwesenheit ?? [],
    absagen: t.absagen ?? [],
    absage_gruende: t.absageGruende ?? {},
    bild_url: t.bildUrl ?? null,
  }));
  if (rows.length === 0) return;
  const { error } = await supabase.from("termine").upsert(rows);
  if (error) throw error;
}

export async function addTermin(entry: Omit<StammtischTermin, "id" | "createdAt" | "aktiv">): Promise<StammtischTermin> {
  const stammtischId = await getStammtischId();
  const termin: StammtischTermin = {
    ...entry,
    id: nextId(),
    aktiv: false,
    createdAt: new Date().toISOString(),
  };
  const { error } = await supabase.from("termine").insert({
    id: termin.id,
    stammtisch_id: stammtischId,
    art: termin.art,
    titel: termin.titel ?? null,
    datum: termin.datum,
    datum_bis: termin.datumBis ?? null,
    start_zeit: termin.startZeit ?? null,
    end_zeit: termin.endZeit ?? null,
    ort: termin.ort ?? null,
    notizen: termin.notizen ?? null,
    aktiv: false,
    created_at: termin.createdAt,
    anwesenheit: [],
    absagen: [],
    absage_gruende: {},
    bild_url: null,
  });
  if (error) throw error;
  return termin;
}

/**
 * Legt mehrere Termine in einem einzigen Insert an (Serientermine). Vermeidet
 * die frühere Schleife mit einem Roundtrip pro Termin — bei 52 Wochen Serie
 * war das spürbar zäh und brach bei einem Fehler mitten im Bestand ab.
 */
export async function addTermine(
  entries: Omit<StammtischTermin, "id" | "createdAt" | "aktiv">[]
): Promise<StammtischTermin[]> {
  if (entries.length === 0) return [];
  const stammtischId = await getStammtischId();
  const createdAt = new Date().toISOString();
  const termine: StammtischTermin[] = entries.map((entry) => ({
    ...entry,
    id: nextId(),
    aktiv: false,
    createdAt,
  }));
  const rows = termine.map((termin) => ({
    id: termin.id,
    stammtisch_id: stammtischId,
    art: termin.art,
    titel: termin.titel ?? null,
    datum: termin.datum,
    datum_bis: termin.datumBis ?? null,
    start_zeit: termin.startZeit ?? null,
    end_zeit: termin.endZeit ?? null,
    ort: termin.ort ?? null,
    notizen: termin.notizen ?? null,
    aktiv: false,
    created_at: termin.createdAt,
    anwesenheit: [],
    absagen: [],
    absage_gruende: {},
    bild_url: null,
  }));
  const { error } = await supabase.from("termine").insert(rows);
  if (error) throw error;
  return termine;
}

function terminPatchToRow(partial: Partial<StammtischTermin>): Record<string, unknown> {
  // `in` statt `!== undefined`: ein explizit auf undefined gesetztes Feld
  // (z. B. Bild entfernen, Ort geleert) wird als null gespeichert.
  const patch: Record<string, unknown> = {};
  if ("art" in partial) patch.art = partial.art;
  if ("titel" in partial) patch.titel = partial.titel ?? null;
  if ("datum" in partial) patch.datum = partial.datum;
  if ("datumBis" in partial) patch.datum_bis = partial.datumBis ?? null;
  if ("startZeit" in partial) patch.start_zeit = partial.startZeit ?? null;
  if ("endZeit" in partial) patch.end_zeit = partial.endZeit ?? null;
  if ("ort" in partial) patch.ort = partial.ort ?? null;
  if ("notizen" in partial) patch.notizen = partial.notizen ?? null;
  if ("aktiv" in partial) patch.aktiv = partial.aktiv;
  if ("startedAt" in partial) patch.started_at = partial.startedAt ?? null;
  if ("endedAt" in partial) patch.ended_at = partial.endedAt ?? null;
  if ("anwesenheit" in partial) patch.anwesenheit = partial.anwesenheit;
  if ("absagen" in partial) patch.absagen = partial.absagen;
  if ("absageGruende" in partial) patch.absage_gruende = partial.absageGruende;
  if ("bildUrl" in partial) patch.bild_url = partial.bildUrl ?? null;
  return patch;
}

export async function updateTermin(id: string, partial: Partial<StammtischTermin>): Promise<void> {
  const patch = terminPatchToRow(partial);
  const { error } = await supabase.from("termine").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deleteTermin(id: string): Promise<void> {
  const { data } = await supabase.from("termine").select("bild_url").eq("id", id).maybeSingle();
  const { error } = await supabase.from("termine").delete().eq("id", id);
  if (error) throw error;
  await bilderLoeschen([data?.bild_url]);
}

// ─── Protokolle ───────────────────────────────────────────────────────────────

function rowToProtokoll(row: any): Protokoll {
  return {
    id: row.id,
    terminId: row.termin_id,
    titel: row.titel ?? undefined,
    inhalt: row.inhalt,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function loadProtokolle(): Promise<Protokoll[]> {
  const stammtischId = await getStammtischId();
  return withCache(`protokolle_${stammtischId}`, async () => {
    const { data, error } = await supabase
      .from("protokolle")
      .select("*, termine!inner(stammtisch_id)")
      .eq("termine.stammtisch_id", stammtischId);
    if (error) throw error;
    return (data ?? []).map(rowToProtokoll);
  });
}

/** Direkt vom Server, ohne Cache – für die Entscheidung „neu anlegen oder ändern“. */
async function fetchProtokoll(terminId: string): Promise<Protokoll | null> {
  const { data, error } = await supabase
    .from("protokolle")
    .select("*")
    .eq("termin_id", terminId)
    .maybeSingle();
  if (error) throw error;
  return data ? rowToProtokoll(data) : null;
}

export async function loadProtokoll(terminId: string): Promise<Protokoll | null> {
  return withCache(`protokoll_${terminId}`, () => fetchProtokoll(terminId));
}

export async function saveProtokoll(
  terminId: string,
  inhalt: string,
  titel?: string
): Promise<Protokoll> {
  const now = new Date().toISOString();
  const existing = await fetchProtokoll(terminId);
  if (existing) {
    const { data, error } = await supabase
      .from("protokolle")
      .update({ inhalt, titel: titel ?? null, updated_at: now })
      .eq("id", existing.id)
      .select()
      .single();
    if (error || !data) throw error;
    return rowToProtokoll(data);
  }
  const row = {
    id: nextId(),
    termin_id: terminId,
    titel: titel ?? null,
    inhalt,
    created_at: now,
    updated_at: now,
  };
  const { error } = await supabase.from("protokolle").insert(row);
  if (error) throw error;
  return rowToProtokoll(row);
}

export async function deleteProtokoll(terminId: string): Promise<void> {
  const { error } = await supabase.from("protokolle").delete().eq("termin_id", terminId);
  if (error) throw error;
}

// ─── Strafen ──────────────────────────────────────────────────────────────────

export function rowToStrafLog(row: any): StrafLog {
  return {
    id: row.id,
    memberId: row.member_id,
    terminId: row.termin_id ?? undefined,
    kategorie: row.kategorie,
    betrag: Number(row.betrag),
    notiz: row.notiz ?? undefined,
    loggedAt: row.logged_at,
    beglichen: row.beglichen,
  };
}

export async function loadStrafLogs(memberId: string): Promise<StrafLog[]> {
  return withCache(`straflogs_${memberId}`, async () => {
    const { data, error } = await supabase
      .from("straf_logs")
      .select("*")
      .eq("member_id", memberId)
      .order("logged_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map(rowToStrafLog);
  });
}

export async function saveStrafLogs(memberId: string, logs: StrafLog[]): Promise<void> {
  const { error: delError } = await supabase.from("straf_logs").delete().eq("member_id", memberId);
  if (delError) throw delError;
  if (logs.length === 0) return;
  const rows = logs.map((l) => ({
    id: l.id,
    member_id: memberId,
    termin_id: l.terminId ?? null,
    kategorie: l.kategorie,
    betrag: l.betrag,
    notiz: l.notiz ?? null,
    logged_at: l.loggedAt,
    beglichen: l.beglichen,
  }));
  const { error } = await supabase.from("straf_logs").insert(rows);
  if (error) throw error;
}

export async function addStrafLog(
  memberId: string,
  entry: Omit<StrafLog, "id" | "memberId">
): Promise<StrafLog> {
  const log: StrafLog = { ...entry, id: nextId(), memberId };
  const { error } = await supabase.from("straf_logs").insert({
    id: log.id,
    member_id: memberId,
    termin_id: log.terminId ?? null,
    kategorie: log.kategorie,
    betrag: log.betrag,
    notiz: log.notiz ?? null,
    logged_at: log.loggedAt,
    beglichen: log.beglichen,
  });
  if (error) throw error;
  return log;
}

export async function updateStrafLog(memberId: string, logId: string, partial: Partial<StrafLog>): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (partial.kategorie !== undefined) patch.kategorie = partial.kategorie;
  if (partial.betrag !== undefined) patch.betrag = partial.betrag;
  if (partial.notiz !== undefined) patch.notiz = partial.notiz ?? null;
  if (partial.loggedAt !== undefined) patch.logged_at = partial.loggedAt;
  if (partial.beglichen !== undefined) patch.beglichen = partial.beglichen;
  if (partial.terminId !== undefined) patch.termin_id = partial.terminId ?? null;
  const { error } = await supabase.from("straf_logs").update(patch).eq("id", logId);
  if (error) throw error;
}

export async function deleteStrafLog(memberId: string, logId: string): Promise<void> {
  const { error } = await supabase.from("straf_logs").delete().eq("id", logId);
  if (error) throw error;
}

export async function loadAllStrafLogs(memberIds: string[]): Promise<StrafLog[]> {
  if (memberIds.length === 0) return [];
  const stammtischId = await getStammtischId();
  return withCache(`straflogs_all_${stammtischId}`, async () => {
    const { data, error } = await supabase
      .from("straf_logs")
      .select("*")
      .in("member_id", memberIds);
    if (error) throw error;
    return (data ?? []).map(rowToStrafLog);
  });
}

// ─── Strafenkategorien (pro Stammtisch anpassbar) ──────────────────────────────

function rowToStrafKategorieDef(row: any): StrafKategorieDef {
  return {
    id: row.id,
    label: row.label,
    betrag: Number(row.betrag),
    emoji: row.emoji ?? "💰",
    beschreibung: row.beschreibung ?? undefined,
    reihenfolge: row.reihenfolge,
    istSystem: row.ist_system,
    systemKey: row.system_key ?? undefined,
    spielEreignisTypId: row.spiel_ereignis_typ_id ?? undefined,
  };
}

export async function loadStrafKategorien(): Promise<StrafKategorieDef[]> {
  const stammtischId = await getStammtischId();
  return withCache(`strafkategorien_${stammtischId}`, async () => {
    const { data, error } = await supabase
      .from("straf_kategorien")
      .select("*")
      .eq("stammtisch_id", stammtischId)
      .order("reihenfolge", { ascending: true });
    if (error) throw error;
    return (data ?? []).map(rowToStrafKategorieDef);
  });
}

export async function addStrafKategorie(
  entry: Omit<StrafKategorieDef, "id" | "istSystem" | "systemKey">
): Promise<StrafKategorieDef> {
  const stammtischId = await getStammtischId();
  const kat: StrafKategorieDef = { ...entry, id: nextId(), istSystem: false };
  const { error } = await supabase.from("straf_kategorien").insert({
    id: kat.id,
    stammtisch_id: stammtischId,
    label: kat.label,
    betrag: kat.betrag,
    emoji: kat.emoji,
    beschreibung: kat.beschreibung ?? null,
    reihenfolge: kat.reihenfolge,
    ist_system: false,
  });
  if (error) throw error;
  return kat;
}

export async function updateStrafKategorie(id: string, partial: Partial<StrafKategorieDef>): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (partial.label !== undefined) patch.label = partial.label;
  if (partial.betrag !== undefined) patch.betrag = partial.betrag;
  if (partial.emoji !== undefined) patch.emoji = partial.emoji;
  if (partial.beschreibung !== undefined) patch.beschreibung = partial.beschreibung ?? null;
  if (partial.reihenfolge !== undefined) patch.reihenfolge = partial.reihenfolge;
  const { error } = await supabase.from("straf_kategorien").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deleteStrafKategorie(id: string): Promise<void> {
  const { error } = await supabase.from("straf_kategorien").delete().eq("id", id).eq("ist_system", false);
  if (error) throw error;
}

/** Übernimmt eine STRAF_KATEGORIEN_VORLAGEN-Vorlage 1:1 als neue, eigene Kategorie. */
export async function instantiateStrafKategorieVorlage(
  vorlage: { label: string; betrag: number; emoji: string; beschreibung?: string },
  reihenfolge: number
): Promise<StrafKategorieDef> {
  return addStrafKategorie({
    label: vorlage.label,
    betrag: vorlage.betrag,
    emoji: vorlage.emoji,
    beschreibung: vorlage.beschreibung,
    reihenfolge,
  });
}

// ─── Kasse ────────────────────────────────────────────────────────────────────

function rowToKassenEintrag(row: any): KassenEintrag {
  return {
    id: row.id,
    typ: row.typ,
    betrag: Number(row.betrag),
    beschreibung: row.beschreibung ?? undefined,
    terminId: row.termin_id ?? undefined,
    bezahltVon: row.bezahlt_von ?? undefined,
    datum: row.datum,
    beglichen: row.beglichen ?? undefined,
    teilnehmerIds: row.teilnehmer_ids ?? undefined,
    beglichenIds: row.beglichen_ids ?? undefined,
  };
}

export async function loadKasse(): Promise<KassenEintrag[]> {
  const stammtischId = await getStammtischId();
  return withCache(`kasse_${stammtischId}`, async () => {
    const { data, error } = await supabase
      .from("kasse")
      .select("*")
      .eq("stammtisch_id", stammtischId)
      .order("datum", { ascending: false });
    if (error) throw error;
    return (data ?? []).map(rowToKassenEintrag);
  });
}

export async function addKassenEintrag(
  entry: Omit<KassenEintrag, "id">,
  /** Feste Id statt einer neuen, z. B. damit die Einnahme einer Strafe wiederzufinden ist. */
  id?: string
): Promise<KassenEintrag> {
  const stammtischId = await getStammtischId();
  const neu: KassenEintrag = { ...entry, id: id ?? nextId() };
  const zeile = {
    id: neu.id,
    stammtisch_id: stammtischId,
    typ: neu.typ,
    betrag: neu.betrag,
    beschreibung: neu.beschreibung ?? null,
    termin_id: neu.terminId ?? null,
    bezahlt_von: neu.bezahltVon ?? null,
    datum: neu.datum,
    beglichen: neu.beglichen ?? null,
    teilnehmer_ids: neu.teilnehmerIds ?? null,
    beglichen_ids: neu.beglichenIds ?? null,
  };
  // Mit fester Id heißt „gibt es schon“: ist bereits gebucht – kein Fehler, keine zweite Buchung.
  const { error } = id
    ? await supabase.from("kasse").upsert(zeile, { onConflict: "id", ignoreDuplicates: true })
    : await supabase.from("kasse").insert(zeile);
  if (error) throw error;
  return neu;
}

/**
 * Anteil einer Person an einer Rechnung abhaken oder wieder öffnen. Liest den
 * Stand direkt vorher neu, damit der Haken eines anderen nicht verloren geht.
 * Rückgabe: alle, die jetzt beglichen haben.
 */
export async function setAnteilBeglichen(id: string, memberId: string, beglichen: boolean): Promise<string[]> {
  const { data, error } = await supabase.from("kasse").select("beglichen_ids").eq("id", id).single();
  if (error) throw error;
  const andere = ((data.beglichen_ids as string[] | null) ?? []).filter((x) => x !== memberId);
  const next = beglichen ? [...andere, memberId] : andere;
  await updateKassenEintrag(id, { beglichenIds: next });
  return next;
}

export async function updateKassenEintrag(id: string, partial: Partial<KassenEintrag>): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (partial.typ !== undefined) patch.typ = partial.typ;
  if (partial.betrag !== undefined) patch.betrag = partial.betrag;
  if (partial.beschreibung !== undefined) patch.beschreibung = partial.beschreibung ?? null;
  if (partial.terminId !== undefined) patch.termin_id = partial.terminId ?? null;
  if (partial.bezahltVon !== undefined) patch.bezahlt_von = partial.bezahltVon ?? null;
  if (partial.datum !== undefined) patch.datum = partial.datum;
  if (partial.beglichen !== undefined) patch.beglichen = partial.beglichen ?? null;
  if (partial.teilnehmerIds !== undefined) patch.teilnehmer_ids = partial.teilnehmerIds ?? null;
  if (partial.beglichenIds !== undefined) patch.beglichen_ids = partial.beglichenIds ?? null;
  const { error } = await supabase.from("kasse").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deleteKassenEintrag(id: string): Promise<void> {
  const { error } = await supabase.from("kasse").delete().eq("id", id);
  if (error) throw error;
}

export async function toggleAnwesenheit(terminId: string, memberId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("termine")
    .select("anwesenheit")
    .eq("id", terminId)
    .single();
  if (error) throw error;
  const current: string[] = data.anwesenheit ?? [];
  const updated = current.includes(memberId)
    ? current.filter((id) => id !== memberId)
    : [...current, memberId];
  await updateTermin(terminId, { anwesenheit: updated });
  return updated;
}

export async function setAnwesenheitAll(terminId: string, memberIds: string[]): Promise<void> {
  await updateTermin(terminId, { anwesenheit: memberIds });
}

/** Direkt vom Server, ohne Cache – vor jeder Änderung, damit Punkte von anderen nicht verloren gehen. */
export async function fetchAgenda(terminId: string): Promise<string> {
  const { data, error } = await supabase
    .from("termine")
    .select("agenda")
    .eq("id", terminId)
    .maybeSingle();
  if (error) throw error;
  return (data?.agenda as string | null) ?? "";
}

export async function loadAgenda(terminId: string): Promise<string> {
  return withCache(`agenda_${terminId}`, () => fetchAgenda(terminId));
}

export async function saveAgenda(terminId: string, text: string): Promise<void> {
  const { error } = await supabase.from("termine").update({ agenda: text }).eq("id", terminId);
  if (error) throw error;
}

export async function setRsvpStatus(
  terminId: string,
  memberId: string,
  status: "ja" | "nein" | null,
  grund?: string
): Promise<void> {
  await setRsvpStatusMehrere(terminId, [{ memberId, status, grund }]);
}

/** Mehrere Zu-/Absagen in einem Schreibvorgang, auf dem frischen Stand; alle anderen Antworten bleiben. */
export async function setRsvpStatusMehrere(
  terminId: string,
  aenderungen: { memberId: string; status: "ja" | "nein" | null; grund?: string }[]
): Promise<void> {
  const { data, error } = await supabase
    .from("termine")
    .select("anwesenheit, absagen, absage_gruende")
    .eq("id", terminId)
    .single();
  if (error) throw error;
  const betroffen = new Set(aenderungen.map((a) => a.memberId));
  const anwesenheit: string[] = (data.anwesenheit ?? []).filter((id: string) => !betroffen.has(id));
  const absagen: string[] = (data.absagen ?? []).filter((id: string) => !betroffen.has(id));
  const absageGruende: Record<string, string> = { ...(data.absage_gruende ?? {}) };
  for (const { memberId, status, grund } of aenderungen) {
    if (status === "ja") anwesenheit.push(memberId);
    if (status === "nein") absagen.push(memberId);
    if (status === "nein" && grund?.trim()) absageGruende[memberId] = grund.trim();
    else delete absageGruende[memberId];
  }
  await updateTermin(terminId, { anwesenheit, absagen, absageGruende });
}

/** Setzt/ändert nur die Begründung einer bestehenden Absage, ohne den Status anzufassen. */
export async function setAbsageGrund(terminId: string, memberId: string, grund: string): Promise<void> {
  const { data, error } = await supabase
    .from("termine")
    .select("absage_gruende")
    .eq("id", terminId)
    .single();
  if (error) throw error;
  const absageGruende: Record<string, string> = { ...(data.absage_gruende ?? {}) };
  if (grund.trim()) absageGruende[memberId] = grund.trim();
  else delete absageGruende[memberId];
  await updateTermin(terminId, { absageGruende });
}

// ─── Activity-Feed ─────────────────────────────────────────────────────────────

export function rowToActivity(row: any): ActivityLogEntry {
  return {
    id: row.id,
    createdAt: row.created_at,
    actorMemberId: row.actor_member_id ?? undefined,
    subjectMemberId: row.subject_member_id ?? undefined,
    actionType: row.action_type,
    terminId: row.termin_id ?? undefined,
    refId: row.ref_id ?? undefined,
    meta: row.meta ?? {},
  };
}

/**
 * Chronik-Eintrag (und Push). Wirft bewusst nie: Er kommt immer nach der
 * eigentlichen Aktion. Ein Fehler hier ließe eine gespeicherte Strafe oder
 * Buchung wie gescheitert aussehen – und sie würde doppelt eingetragen.
 */
export async function logActivity(entry: ActivityEingabe, opts: { ohnePush?: boolean } = {}): Promise<void> {
  try {
    await schreibeActivity(entry, !!opts.ohnePush);
  } catch (e) {
    console.warn("Chronik-Eintrag fehlgeschlagen:", e);
  }
}

interface ActivityEingabe {
  actorMemberId?: string;
  subjectMemberId?: string;
  actionType: ActivityActionType;
  terminId?: string;
  refId?: string;
  meta?: Record<string, unknown>;
}

async function schreibeActivity(entry: ActivityEingabe, ohnePush: boolean): Promise<void> {
  const stammtischId = await getStammtischId();
  const row = {
    id: nextId(),
    stammtisch_id: stammtischId,
    created_at: new Date().toISOString(),
    actor_member_id: entry.actorMemberId ?? null,
    subject_member_id: entry.subjectMemberId ?? null,
    action_type: entry.actionType,
    termin_id: entry.terminId ?? null,
    ref_id: entry.refId ?? null,
    meta: entry.meta ?? {},
  };
  const { error } = await supabase.from("activity_log").insert(row);
  if (error) throw error;
  const activity = rowToActivity(row);
  if (!ohnePush) sendActivityPush(stammtischId, activity);
}

export async function loadActivityFeed(limitCount = 100): Promise<ActivityLogEntry[]> {
  const stammtischId = await getStammtischId();
  return withCache(`activity_${stammtischId}_${limitCount}`, async () => {
    const { data, error } = await supabase
      .from("activity_log")
      .select("*")
      .eq("stammtisch_id", stammtischId)
      .order("created_at", { ascending: false })
      .limit(limitCount);
    if (error) throw error;
    return (data ?? []).map(rowToActivity);
  });
}

/** Ältere Feed-Einträge vor `beforeCreatedAt` nachladen ("Mehr laden") — ungecacht, nur online sinnvoll. */
export async function loadActivityFeedBefore(beforeCreatedAt: string, limitCount = 50): Promise<ActivityLogEntry[]> {
  const stammtischId = await getStammtischId();
  const { data, error } = await supabase
    .from("activity_log")
    .select("*")
    .eq("stammtisch_id", stammtischId)
    .lt("created_at", beforeCreatedAt)
    .order("created_at", { ascending: false })
    .limit(limitCount);
  if (error) throw error;
  return (data ?? []).map(rowToActivity);
}
