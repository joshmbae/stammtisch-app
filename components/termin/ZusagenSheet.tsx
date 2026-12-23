import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { MemberProfile } from "../../types";
import { FONT, RADIUS, TYPE, ThemeColors } from "../../constants/design";
import { useColors, useThemedStyles } from "../../contexts/ThemeContext";
import { RsvpStatus, TerminAbend } from "../../utils/useTerminAbend";
import { displayName } from "../../utils/format";
import { mitHinweis, showAlert } from "../../utils/alert";
import { Avatar, Button, PressableScale, Sheet } from "../ui";

/**
 * Admin trägt Zu- und Absagen für andere ein – etwa für alle, die die App
 * nicht haben. Erst antippen, dann alles auf einmal speichern: So gibt es
 * eine Änderung am Termin statt einer pro Person.
 */
export function ZusagenSheet({ visible, abend, mitglieder, onClose }: {
  visible: boolean;
  abend: TerminAbend;
  /** Wer eingetragen werden kann (ohne einen selbst). */
  mitglieder: MemberProfile[];
  onClose: () => void;
}) {
  const c = useColors();
  const styles = useThemedStyles(makeStyles);
  /** Nur die noch nicht gespeicherten Änderungen. */
  const [entwurf, setEntwurf] = useState<Record<string, RsvpStatus>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) setEntwurf({}); }, [visible]);

  const t = abend.termin!;
  const gespeichert = (id: string): RsvpStatus => (t.anwesenheit?.includes(id) ? "ja" : t.absagen?.includes(id) ? "nein" : null);
  const status = (id: string): RsvpStatus => (id in entwurf ? entwurf[id] : gespeichert(id));
  const aenderungen = mitglieder.filter((m) => status(m.id) !== gespeichert(m.id)).map((m) => ({ memberId: m.id, status: status(m.id) }));
  const offene = mitglieder.filter((m) => status(m.id) === null);

  // Nochmal tippen nimmt die Antwort zurück, wie bei der eigenen Zusage.
  const tippen = (id: string, s: "ja" | "nein") => setEntwurf((e) => ({ ...e, [id]: status(id) === s ? null : s }));

  async function speichern() {
    setBusy(true);
    const ok = await mitHinweis(() => abend.rsvpFuerAndere(aenderungen));
    setBusy(false);
    if (ok) onClose();
  }

  function schliessen() {
    if (busy) return;
    if (aenderungen.length === 0) { onClose(); return; }
    showAlert("Änderungen verwerfen?", "Deine Einträge sind noch nicht gespeichert.", [
      { text: "Weiter eintragen", style: "cancel" },
      { text: "Verwerfen", style: "destructive", onPress: onClose },
    ]);
  }

  return (
    <Sheet
      visible={visible}
      onClose={schliessen}
      title="Für andere eintragen"
      footer={
        <Button
          label={aenderungen.length > 0 ? `Speichern (${aenderungen.length})` : "Speichern"}
          variant="blue"
          haptic="erfolg"
          loading={busy}
          disabled={aenderungen.length === 0}
          onPress={speichern}
        />
      }
    >
      <Text style={styles.text}>Für alle, die die App nicht haben oder dir direkt Bescheid geben.</Text>
      <View>
        {mitglieder.map((m, i) => {
          const s = status(m.id);
          const name = displayName(m);
          return (
            <View key={m.id} style={[styles.zeile, i > 0 && styles.trenner]}>
              <Avatar name={name} color={m.avatarColor} photoUri={m.photoUri} size={36} absent={s !== "ja"} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.name} numberOfLines={1}>{name}</Text>
                <Text style={styles.sub}>{s === "ja" ? "dabei" : s === "nein" ? "kann nicht" : "offen"}</Text>
              </View>
              <PressableScale
                onPress={() => tippen(m.id, "ja")}
                disabled={busy}
                haptic="leicht"
                style={[styles.knopf, s === "ja" && { backgroundColor: c.success }]}
                accessibilityState={{ selected: s === "ja" }}
                accessibilityLabel={`${name} ist dabei`}
              >
                <Ionicons name="checkmark" size={22} color={s === "ja" ? c.onAccent : c.textMid} />
              </PressableScale>
              <PressableScale
                onPress={() => tippen(m.id, "nein")}
                disabled={busy}
                haptic="leicht"
                style={[styles.knopf, s === "nein" && { backgroundColor: c.coral }]}
                accessibilityState={{ selected: s === "nein" }}
                accessibilityLabel={`${name} kann nicht`}
              >
                <Ionicons name="close" size={22} color={s === "nein" ? c.onCoral : c.textMid} />
              </PressableScale>
            </View>
          );
        })}
      </View>
      {offene.length > 1 ? (
        <Button
          label={`Alle ${offene.length} offenen sind dabei`}
          variant="ghost"
          disabled={busy}
          onPress={() => setEntwurf((e) => ({ ...e, ...Object.fromEntries(offene.map((m) => [m.id, "ja" as const])) }))}
        />
      ) : null}
    </Sheet>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    text: { ...TYPE.body, color: c.textMid },
    zeile: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 60 },
    trenner: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    name: { fontFamily: FONT.w600, fontSize: 16, color: c.textDark },
    sub: { ...TYPE.caption, fontSize: 13, color: c.textMuted },
    knopf: { width: 48, height: 44, borderRadius: RADIUS.pill, alignItems: "center", justifyContent: "center", backgroundColor: c.card },
  });
