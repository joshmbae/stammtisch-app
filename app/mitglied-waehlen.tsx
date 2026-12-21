import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { MemberProfile, StammtischVerordnung } from "../types";
import { loadMembers, loadVerordnung } from "../utils/storage";
import { useSession } from "../contexts/SessionContext";
import { useStammtisch } from "../contexts/StammtischContext";
import { FONT, TYPE, ThemeColors } from "../constants/design";
import { useColors, useThemedStyles } from "../contexts/ThemeContext";
import StammtischLogo from "../components/StammtischLogo";
import LoadingSpinner from "../components/LoadingSpinner";
import ErrorState from "../components/ErrorState";
import { useScreenLoad } from "../utils/useScreenLoad";
import { displayName } from "../utils/format";
import { pinFehlertext, verifyPin } from "../utils/pin";
import { hasSeenAppIntro } from "../utils/onboarding";
import { Avatar, Button, Card, PressableScale, Screen } from "../components/ui";
import { PinSheet } from "../components/einstieg/PinSheet";

export default function MitgliedWaehlenScreen() {
  const c = useColors();
  const styles = useThemedStyles(makeStyles);
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [verordnung, setVerordnung] = useState<StammtischVerordnung | null>(null);
  const [pendingMember, setPendingMember] = useState<MemberProfile | null>(null);
  const [pinError, setPinError] = useState<string | undefined>(undefined);
  const { setActiveSession, clearSession } = useSession();
  const { stammtischName, stammtischVerlassen } = useStammtisch();

  // Wechseln, nicht vergessen: der Stammtisch bleibt in „Deine Stammtische“
  // (clearStammtisch wäre für gelöschte Stammtische und nimmt ihn aus der Liste).
  async function handleStammtischWechseln() {
    await clearSession();
    await stammtischVerlassen(stammtischName ?? undefined);
    router.replace("/stammtisch-waehlen");
  }

  // Über useScreenLoad statt eigenem Effekt: ohne Netz blieb sonst der Spinner für immer stehen.
  const { loading, error, retry } = useScreenLoad(async () => {
    const [ms, v] = await Promise.all([loadMembers(), loadVerordnung()]);
    setMembers(ms);
    setVerordnung(v);
  }, []);

  async function goToApp(memberId: string) {
    const seen = await hasSeenAppIntro(memberId);
    router.replace(seen ? "/(tabs)/home" : "/onboarding-intro");
  }

  async function handleSelect(member: MemberProfile) {
    if (member.pinHash) {
      setPinError(undefined);
      setPendingMember(member);
      return;
    }
    await setActiveSession(member.id);
    await goToApp(member.id);
  }

  async function handlePinVerify(pin: string) {
    if (!pendingMember) return;
    const r = await verifyPin(pendingMember.id, pin);
    if (r !== "ok") {
      setPinError(pinFehlertext(r));
      return;
    }
    await setActiveSession(pendingMember.id);
    setPendingMember(null);
    await goToApp(pendingMember.id);
  }

  if (loading) return <LoadingSpinner />;
  if (error) return <ErrorState message={error} onRetry={retry} />;

  const name = verordnung?.name || stammtischName || "Euer Stammtisch";
  const info = [verordnung?.treffpunkt, `${members.length} ${members.length === 1 ? "Mitglied" : "Mitglieder"}`].filter(Boolean).join(" · ");

  return (
    <Screen contentStyle={styles.content}>
      <View style={styles.kopf}>
        <StammtischLogo size={44} uri={verordnung?.logoUrl} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.stammtisch} numberOfLines={1}>{name}</Text>
          <Text style={styles.muted} numberOfLines={1}>{info}</Text>
        </View>
      </View>

      <View style={styles.intro}>
        <Text style={styles.titel} accessibilityRole="header">Wer bist du?</Text>
        <Text style={styles.untertitel}>{members.length > 0 ? "Tipp auf deinen Namen – oder leg dich neu an." : "Hier ist noch niemand eingetragen."}</Text>
      </View>

      {members.length > 0 ? (
        <View style={styles.grid}>
          {members.map((m, i) => (
            <View key={m.id} style={styles.zelle}>
              <Card
                enterIndex={i}
                onPress={() => handleSelect(m)}
                style={styles.karte}
                accessibilityLabel={`${displayName(m)}, ${m.rollen[0]}${m.pinHash ? ", mit PIN geschützt" : ""}`}
              >
                <View>
                  <Avatar name={displayName(m)} color={m.avatarColor} photoUri={m.photoUri} size={52} />
                  {m.pinHash ? (
                    <View style={styles.schloss}>
                      <Ionicons name="lock-closed" size={11} color={c.onMustard} />
                    </View>
                  ) : null}
                </View>
                <Text style={styles.name} numberOfLines={1}>{displayName(m)}</Text>
                <Text style={styles.rolle} numberOfLines={1}>{m.istAdmin ? "Admin" : m.rollen[0]}</Text>
              </Card>
            </View>
          ))}
          {/* Neu in der Runde: noch nicht in der Liste – selbst anlegen. */}
          <View style={styles.zelle}>
            <PressableScale onPress={() => router.push("/member/new?ich=1")} scaleTo={0.97} style={[styles.karte, styles.neu, { borderColor: c.borderDark }]} accessibilityRole="button" accessibilityLabel="Ich bin neu, mich anlegen">
              <View style={[styles.neuIcon, { backgroundColor: c.blueBg }]}>
                <Ionicons name="person-add-outline" size={24} color={c.blue} />
              </View>
              <Text style={[styles.name, { color: c.blue }]} numberOfLines={1}>Ich bin neu</Text>
              <Text style={styles.rolle} numberOfLines={1}>mich anlegen</Text>
            </PressableScale>
          </View>
        </View>
      ) : (
        <Card style={{ gap: 12 }}>
          <Text style={styles.muted}>Leg dich zuerst selbst an – du wirst das erste Mitglied und am besten Admin. Die anderen wählen sich später hier aus oder legen sich an.</Text>
          <Button label="Mich anlegen" icon="person-add-outline" variant="blue" onPress={() => router.push("/member/new?erstes=1")} />
        </Card>
      )}

      <View style={{ flex: 1 }} />

      <View style={styles.unten}>
        {/* Ohne Mitglieder gibt es nichts zum Umschauen – dann nur „Mich anlegen“ oben. */}
        {members.length > 0 ? (
          <>
            <Button
              label="Nur umschauen"
              variant="secondary"
              colors={{ bg: c.cardAlt, fg: c.textDark }}
              onPress={async () => { await clearSession(); router.replace("/(tabs)/home"); }}
              style={{ alignSelf: "stretch" }}
              accessibilityLabel="Nur umschauen, ohne Profil. Zusagen und Eintragen gehen erst mit Profil"
            />
            <Text style={[styles.muted, { textAlign: "center" }]}>Ohne Profil – zusagen und eintragen geht erst, wenn du dich auswählst.</Text>
          </>
        ) : null}
        <PressableScale onPress={handleStammtischWechseln} style={styles.wechseln} accessibilityLabel="Anderer Stammtisch">
          <Ionicons name="swap-horizontal" size={18} color={c.blue} />
          <Text style={styles.wechselnText}>Anderer Stammtisch</Text>
        </PressableScale>
      </View>

      <PinSheet member={pendingMember} error={pinError} onCancel={() => setPendingMember(null)} onSubmit={handlePinVerify} />
    </Screen>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    content: { flexGrow: 1, paddingBottom: 24 },
    kopf: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 4, paddingTop: 10 },
    stammtisch: { ...TYPE.heading, color: c.textDark },
    muted: { ...TYPE.caption, fontSize: 13, color: c.textMuted },
    intro: { paddingHorizontal: 4, marginTop: 10, marginBottom: 6 },
    titel: { fontFamily: FONT.w700, fontSize: 28, letterSpacing: -0.5, color: c.textDark },
    untertitel: { fontFamily: FONT.w600, fontSize: 15, color: c.textMuted, marginTop: 4 },
    grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 },
    zelle: { width: "33.333%", padding: 4 },
    neu: { borderWidth: 1.5, borderStyle: "dashed", backgroundColor: "transparent" },
    neuIcon: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center" },
    karte: { minHeight: 124, alignItems: "center", justifyContent: "center", gap: 3, paddingHorizontal: 8, paddingVertical: 14, borderRadius: 26 },
    schloss: {
      position: "absolute", right: -4, bottom: -3, width: 22, height: 22, borderRadius: 11,
      backgroundColor: c.mustard, borderWidth: 2, borderColor: c.card, alignItems: "center", justifyContent: "center",
    },
    name: { fontFamily: FONT.w700, fontSize: 15, color: c.textDark, marginTop: 4, maxWidth: "100%" },
    rolle: { ...TYPE.caption, color: c.textMuted, maxWidth: "100%" },
    unten: { alignItems: "center", gap: 4, marginTop: 16 },
    wechseln: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingHorizontal: 12 },
    wechselnText: { fontFamily: FONT.w600, fontSize: 14, color: c.blue },
  });
