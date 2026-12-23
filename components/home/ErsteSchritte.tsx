import React, { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { MemberProfile, StammtischTermin, StammtischVerordnung } from "../../types";
import { FONT, RADIUS, TYPE, ThemeColors } from "../../constants/design";
import { useColors, useThemedStyles } from "../../contexts/ThemeContext";
import { getStammtischId } from "../../utils/storage";
import { showAlert } from "../../utils/alert";
import { rundeEinladen } from "../../utils/einladen";
import { SYMBOL } from "../../constants/symbole";
import { useStrafenAktiv } from "../../utils/strafenSchalter";
import { Card, Emoji, IconSquircle, PressableScale, Ton } from "../ui";

interface ChecklistenStand {
  /** Von Hand ausgeblendet. */
  aus?: boolean;
  /** Schritte, die schon angetippt wurden. */
  angetippt?: string[];
}

/**
 * Was sich eine Checkliste auf diesem Gerät merkt. `stand` ist null, bis er
 * geladen ist. `schluessel` baut den Speicherort aus der Stammtisch-Id.
 */
export function useChecklistenStand(schluessel: (stammtischId: string) => string, dep?: string) {
  const [stand, setStand] = useState<ChecklistenStand | null>(null);

  useFocusEffect(
    useCallback(() => {
      let aktiv = true;
      getStammtischId()
        .then((id) => AsyncStorage.getItem(schluessel(id)))
        // "aus" ohne JSON: so stand es bis 1.10 bei „Willkommen“.
        .then((v) => { if (aktiv) setStand(v === "aus" ? { aus: true } : v ? JSON.parse(v) : {}); })
        .catch(() => { if (aktiv) setStand({}); });
      return () => { aktiv = false; };
    }, [dep])
  );

  function merken(neu: ChecklistenStand) {
    const s = { ...stand, ...neu };
    setStand(s);
    getStammtischId().then((id) => AsyncStorage.setItem(schluessel(id), JSON.stringify(s))).catch(() => {});
  }

  return {
    stand,
    ausblenden: () => merken({ aus: true }),
    /** Antippen genügt: Der Schritt gilt als erledigt, egal was danach passiert. */
    abhaken: (schritte: Schritt[]): Schritt[] => schritte.map((s) => ({
      ...s,
      erledigt: s.erledigt || !!stand?.angetippt?.includes(s.key),
      los: () => {
        if (!stand?.angetippt?.includes(s.key)) merken({ angetippt: [...(stand?.angetippt ?? []), s.key] });
        s.los();
      },
    })),
  };
}

/**
 * Checkliste für neue Stammtische auf Home, nur für Admins: vier Schritte
 * (Admin, Grunddaten, Runde einladen, erster Termin). Abgehakt ist, was angetippt
 * wurde oder ohnehin schon eingerichtet ist. Darunter
 * eine Zeile mit Hinweis, dass Satzung, Strafen und Spiele in den
 * Einstellungen liegen – kein Pflichtteil. Verschwindet, wenn die vier
 * erledigt sind, von Hand ausgeblendet wurde oder der Stammtisch schon
 * mehrere Abende hinter sich hat.
 */
export function ErsteSchritte({ verordnung, members, termine, ich }: {
  verordnung: StammtischVerordnung | null;
  members: MemberProfile[];
  termine: StammtischTermin[];
  ich: MemberProfile | null;
}) {
  const c = useColors();
  const styles = useThemedStyles(makeStyles);
  const { stand, ausblenden, abhaken } = useChecklistenStand((id) => `st_erste_schritte_${id}`);
  const mitStrafen = useStrafenAktiv();

  if (!stand || stand.aus) return null;
  // Einrichten ist Sache der Admins: Die anderen sehen die Checkliste nicht.
  // Gibt es noch keinen Admin, sieht sie jede:r (sonst richtet es niemand ein).
  if (members.some((m) => m.istAdmin) && !ich?.istAdmin) return null;
  const heute = new Date().toISOString().slice(0, 10);
  // Eingespielte Runden brauchen das nicht mehr.
  if (termine.filter((t) => t.datum < heute).length >= 3) return null;

  const name = verordnung?.name ?? "";
  const schritte = abhaken([
    // Admin zuerst: Wer gründet, ist es meist schon – dann steht gleich ein Haken da.
    {
      key: "admin", emoji: SYMBOL.krone, ton: "mustard",
      titel: "Admin festlegen", text: "Dann darf nicht jede:r alles ändern",
      erledigt: members.some((m) => m.istAdmin),
      los: () => router.push(ich ? `/member/edit/${ich.id}` : "/mitglieder"),
    },
    {
      key: "grunddaten", emoji: SYMBOL.treffpunkt, ton: "blue",
      titel: "Grunddaten eintragen", text: "Treffpunkt und Stammtischtag",
      erledigt: !!verordnung?.treffpunkt && !!verordnung?.stammtischTag,
      los: () => router.push("/einstellungen"),
    },
    {
      key: "einladen", emoji: SYMBOL.rollen, ton: "green",
      titel: "Runde zusammenholen", text: "Einladen oder selbst anlegen – auch ohne App",
      erledigt: members.length >= 2,
      // Hürde am Anfang: Es müssen nicht alle die App laden, einer kann für alle eintragen.
      los: () => showAlert("Wer gehört dazu?", "Schick eine Einladung mit Code – oder leg die anderen selbst an. Wer die App nicht hat, für den sagst du beim Termin zu oder ab.", [
        { text: "Einladung schicken", onPress: () => rundeEinladen(name) },
        { text: "Selbst anlegen", onPress: () => router.push("/member/new") },
        { text: "Abbrechen", style: "cancel" },
      ]),
    },
    {
      key: "termin", emoji: SYMBOL.termin, ton: "blue",
      titel: "Ersten Termin anlegen", text: "Dann können alle zusagen",
      erledigt: termine.length > 0,
      los: () => router.push("/kalender?neu=1"),
    },
  ]);
  const fertig = schritte.filter((s) => s.erledigt).length;
  if (fertig === schritte.length) return null;

  return (
    <ChecklistenKarte titel="Erste Schritte" schritte={schritte} onAus={ausblenden}>
      {/* Kein weiterer Pflichtteil: nur ein Hinweis, wo der Rest liegt. */}
      <PressableScale onPress={() => router.push("/einstellungen")} scaleTo={0.98} style={styles.weiteres} accessibilityRole="link" accessibilityLabel={`Alles Weitere wie ${mitStrafen ? "Satzung, Strafen, Spiele und Strichliste" : "Satzung, Spiele und Strichliste"} in den Einstellungen`}>
        <View style={styles.weiteresIcons}>
          {(mitStrafen ? [SYMBOL.satzung, SYMBOL.strafenkatalog, SYMBOL.spiele, SYMBOL.strichliste] : [SYMBOL.satzung, SYMBOL.spiele, SYMBOL.strichliste]).map((e) => <Emoji key={e} size={16}>{e}</Emoji>)}
        </View>
        <Text style={styles.weiteresText}>
          {`Alles Weitere – ${mitStrafen ? "Satzung, Strafen, Spiele, Strichliste" : "Satzung, Spiele, Strichliste"} – in den `}<Text style={{ color: c.blue, fontFamily: FONT.w600 }}>Einstellungen</Text>
        </Text>
        <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
      </PressableScale>
    </ChecklistenKarte>
  );
}

export interface Schritt {
  key: string;
  emoji: string;
  ton: Ton;
  titel: string;
  text: string;
  erledigt: boolean;
  los: () => void;
}

/**
 * Checkliste als Karte: Titel, „x von y erledigt“, Fortschrittsbalken, die
 * Schritte (erledigte abgehakt, aber weiter antippbar) und optional ein Fuß.
 * Gemeinsam für „Erste Schritte“ (Gründer) und „Willkommen“ (Beitretende).
 */
export function ChecklistenKarte({ titel, schritte, onAus, children }: {
  titel: string;
  schritte: Schritt[];
  onAus: () => void;
  children?: React.ReactNode;
}) {
  const c = useColors();
  const styles = useThemedStyles(makeStyles);
  const fertig = schritte.filter((s) => s.erledigt).length;
  return (
    <Card enterIndex={0} style={{ gap: 10 }}>
      <View style={styles.kopf}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.titel} accessibilityRole="header">{titel}</Text>
          <Text style={styles.meta}>{`${fertig} von ${schritte.length} erledigt`}</Text>
        </View>
        <PressableScale onPress={onAus} hitSlop={8} style={styles.aus} accessibilityLabel={`${titel} ausblenden`}>
          <Text style={styles.ausText}>Ausblenden</Text>
        </PressableScale>
      </View>
      <View style={[styles.spur, { backgroundColor: c.cardAlt }]}>
        <View style={[styles.fuell, { width: `${Math.round((fertig / schritte.length) * 100)}%`, backgroundColor: c.success }]} />
      </View>
      {schritte.map((s, i) =>
        s.erledigt ? (
          // Durchgestrichen, aber weiter antippbar: Wer nur geschaut hat, kommt so wieder hin.
          <PressableScale key={s.key} onPress={s.los} scaleTo={0.98} style={[styles.zeile, i > 0 && styles.trenner]} accessibilityRole="button" accessibilityLabel={`${s.titel}, erledigt`}>
            <View style={[styles.haken, { backgroundColor: c.success }]}>
              <Ionicons name="checkmark" size={18} color={c.onAccent} />
            </View>
            <Text style={[styles.schritt, styles.schrittErledigt, { flex: 1 }]} numberOfLines={1}>{s.titel}</Text>
          </PressableScale>
        ) : (
          <PressableScale
            key={s.key}
            onPress={s.los}
            scaleTo={0.98}
            style={[styles.zeile, i > 0 && styles.trenner]}
            accessibilityRole="button"
            accessibilityLabel={`${s.titel}. ${s.text}`}
          >
            <IconSquircle emoji={s.emoji} ton={s.ton} size={34} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.schritt} numberOfLines={1}>{s.titel}</Text>
              <Text style={styles.meta} numberOfLines={1}>{s.text}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
          </PressableScale>
        ),
      )}
      {children}
    </Card>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    kopf: { flexDirection: "row", alignItems: "center", gap: 8 },
    titel: { ...TYPE.heading, color: c.textDark },
    meta: { ...TYPE.caption, fontSize: 13, color: c.textMuted },
    aus: { minHeight: 32, justifyContent: "center" },
    ausText: { fontFamily: FONT.w600, fontSize: 13, color: c.textMuted },
    spur: { height: 6, borderRadius: RADIUS.pill, overflow: "hidden" },
    fuell: { height: "100%", borderRadius: RADIUS.pill },
    zeile: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52 },
    trenner: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    haken: { width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center" },
    schritt: { fontFamily: FONT.w600, fontSize: 15, color: c.textDark },
    weiteres: { flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border, paddingTop: 12, marginTop: 2, minHeight: 44 },
    weiteresIcons: { flexDirection: "row", gap: 2 },
    weiteresText: { flex: 1, ...TYPE.caption, fontSize: 13, lineHeight: 18, color: c.textMuted },
    schrittErledigt: { color: c.textMuted, textDecorationLine: "line-through" },
  });
