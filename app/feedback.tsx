import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { TYPE, ThemeColors } from "../constants/design";
import { SYMBOL } from "../constants/symbole";
import { useThemedStyles } from "../contexts/ThemeContext";
import { useSession } from "../contexts/SessionContext";
import { showAlert } from "../utils/alert";
import { displayName } from "../utils/format";
import { FEEDBACK_MAX, FeedbackArt, feedbackSenden, istEmail } from "../utils/feedback";
import { Button, Emoji, Field, ListGroup, Screen, ScreenHeader, SegmentedTabs, ToggleRow, haptik } from "../components/ui";

const ARTEN: { key: FeedbackArt; label: string; frage: string; platzhalter: string }[] = [
  { key: "idee", label: "Idee", frage: "Was wünschst du dir?", platzhalter: "z. B. Man sollte Termine kopieren können" },
  { key: "fehler", label: "Fehler", frage: "Was ist passiert?", platzhalter: "Wo warst du, was hast du getippt, was kam raus?" },
  { key: "sonstiges", label: "Sonstiges", frage: "Was willst du loswerden?", platzhalter: "Lob, Kritik, Fragen …" },
];

/** Feedback an den Entwickler: Art wählen, schreiben, senden. Name und E-Mail (für eine Antwort) sind freiwillig. */
export default function FeedbackScreen() {
  const styles = useThemedStyles(makeStyles);
  const { activeMember } = useSession();
  const [art, setArt] = useState<FeedbackArt>("idee");
  const [text, setText] = useState("");
  const [email, setEmail] = useState("");
  const [emailFehler, setEmailFehler] = useState(false);
  const [mitName, setMitName] = useState(false);
  const [busy, setBusy] = useState(false);
  const [gesendet, setGesendet] = useState(false);
  const wahl = ARTEN.find((a) => a.key === art)!;

  const zurueck = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)/home"));

  async function senden() {
    if (busy || !text.trim()) return;
    if (email.trim() && !istEmail(email)) {
      setEmailFehler(true);
      return;
    }
    setBusy(true);
    try {
      await feedbackSenden(art, text, { memberId: mitName ? activeMember?.id : undefined, email });
      haptik("erfolg");
      setText("");
      setGesendet(true);
    } catch (e: any) {
      showAlert("Nicht gesendet", e?.message ?? "Bitte nochmal versuchen.");
    } finally {
      setBusy(false);
    }
  }

  if (gesendet) {
    return (
      <Screen header={<ScreenHeader back title="Feedback" />} scroll={false}>
        <View style={styles.danke}>
          <Emoji size={56}>{SYMBOL.stammtisch}</Emoji>
          <Text style={styles.dankeTitel} accessibilityRole="header">Danke, ist angekommen!</Text>
          <Text style={styles.dankeText}>Jede Rückmeldung wird gelesen. Gute Ideen kommen in eins der nächsten Updates.</Text>
          <Button label="Fertig" variant="blue" onPress={zurueck} style={styles.breit} />
          <Button label="Noch etwas schreiben" variant="ghost" onPress={() => setGesendet(false)} />
        </View>
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Screen header={<ScreenHeader back title="Feedback" subtitle="Direkt an den Entwickler der App" />} contentStyle={{ gap: 16 }}>
        <SegmentedTabs variant="blue" items={ARTEN} value={art} onChange={setArt} />
        <Field
          label={wahl.frage}
          value={text}
          onChangeText={setText}
          placeholder={wahl.platzhalter}
          multiline
          autoFocus
          maxLength={FEEDBACK_MAX}
          style={styles.feld}
        />
        <Field
          label="E-Mail für eine Antwort (optional)"
          value={email}
          onChangeText={(t) => { setEmail(t); setEmailFehler(false); }}
          onBlur={() => setEmailFehler(!!email.trim() && !istEmail(email))}
          placeholder="name@beispiel.de"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          maxLength={254}
          error={emailFehler}
          hint={emailFehler
            ? "Das sieht nicht nach einer E-Mail-Adresse aus."
            : "Nur eintragen, wenn du eine Antwort möchtest und einverstanden bist, dass deine Adresse mit dem Feedback gespeichert wird. Nur der Entwickler sieht sie."}
        />
        {activeMember ? (
          <ListGroup>
            <ToggleRow
              title="Namen mitschicken"
              subtitle={mitName ? `Für Rückfragen: ${displayName(activeMember)} und dein Stammtisch` : "Aus: Feedback kommt ohne deinen Namen an"}
              emoji={SYMBOL.zusage}
              ton="blue"
              value={mitName}
              onValueChange={setMitName}
            />
          </ListGroup>
        ) : null}
        <Button label="Senden" icon="send" variant="blue" loading={busy} disabled={!text.trim()} onPress={senden} />
        <Text style={styles.hinweis}>Mitgeschickt werden außerdem App-Version und Gerätesystem. Deine Runde sieht das Feedback nicht.</Text>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    feld: { minHeight: 150 },
    hinweis: { ...TYPE.caption, fontSize: 13, lineHeight: 18, color: c.textMuted, textAlign: "center", paddingHorizontal: 12 },
    danke: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 32, paddingBottom: 80 },
    dankeTitel: { ...TYPE.title, color: c.textDark, textAlign: "center", marginTop: 8 },
    dankeText: { ...TYPE.body, color: c.textMid, textAlign: "center" },
    breit: { alignSelf: "stretch", marginTop: 16 },
  });
