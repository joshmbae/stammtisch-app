import React, { useState } from "react";
import { ActivityIndicator, Image, Modal, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { FONT, MAX_FONT_SCALE, RADIUS, TYPE, ThemeColors } from "../../constants/design";
import { useColors, useTheme, useThemedStyles } from "../../contexts/ThemeContext";
import { mitHinweis, showAlert } from "../../utils/alert";
import { Button, LiveTimer, PressableScale, PulseDot, Scrim } from "../ui";
import { PhasenZeile, Phasen } from "./PhasenZeile";

interface Props {
  titel: string;
  untertitel: string;
  bildUrl?: string;
  uploading: boolean;
  onUpload: (localUri: string) => Promise<void>;
  onRemove: () => Promise<void>;
  onBack: () => void;
  onEdit: () => void;
  /** Während der Abend läuft: grünes Band mit Timer statt Foto. */
  live?: { start: Date; now: Date };
  /** Ohne Foto: Fläche in der Farbe der Phase (wie die Karte auf Home). */
  motiv: { flaeche: "blau" | "senf" | "event" };
  /** Vorher › Live › Danach über dem Titel. */
  phasen: Phasen;
  /** Uhrzeit & Akku passend zum Band färben – nur solange es zu sehen ist, sonst stünden sie weiß auf hellem Grund. */
  statusLeiste: boolean;
}

const FOTO_HOEHE = 200;
/** Ohne Foto deutlich flacher: Knöpfe und Phasen oben, Titel unten. */
const MOTIV_HOEHE = 124;

/**
 * Kopf des Termins: mit Foto füllt es das Band (Tippen = groß ansehen), ohne
 * Foto ein flaches Band in der Farbe der Phase (wie die Karte auf Home).
 * Titel und Datum stehen immer hier, damit der Rahmen in allen Phasen gleich
 * bleibt.
 */
export function PhotoBand({ titel, untertitel, bildUrl, uploading, onUpload, onRemove, onBack, onEdit, live, motiv, phasen, statusLeiste }: Props) {
  const c = useColors();
  const { scheme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const [gross, setGross] = useState(false);

  async function waehlen() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      showAlert("Kein Zugriff", "Bitte erlaube den Zugriff auf die Fotobibliothek in den Einstellungen.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: "images", allowsEditing: true, aspect: [16, 9], quality: 0.8 });
    if (result.canceled) return;
    try {
      await onUpload(result.assets[0].uri);
    } catch {
      showAlert("Fehler", "Das Foto konnte nicht hochgeladen werden.");
    }
  }

  function entfernen() {
    showAlert("Foto entfernen?", "Das Foto wird für alle aus dem Termin entfernt.", [
      { text: "Abbrechen", style: "cancel" },
      { text: "Entfernen", style: "destructive", onPress: async () => { setGross(false); await mitHinweis(onRemove, "Das Foto konnte nicht entfernt werden.", "Fehler"); } },
    ]);
  }

  const knoepfe = (
    <View style={[styles.knopfZeile, { top: insets.top + 8 }]} pointerEvents="box-none">
      <PressableScale onPress={onBack} style={styles.rund} accessibilityLabel="Zurück" hitSlop={6}>
        <Ionicons name="chevron-back" size={20} color={c.textDark} />
      </PressableScale>
      <PhasenZeile {...phasen} farbe="#FFFFFF" punkt={c.mustard} aktivText="#1C1B19" grund="foto" />
      {/* Foto ändern/entfernen geht über Antippen des Fotos (Vollbild), daher hier kein eigener Knopf. */}
      <PressableScale onPress={onEdit} style={styles.rund} accessibilityLabel="Termin bearbeiten" hitSlop={6}>
        <Ionicons name="pencil" size={18} color={c.textDark} />
      </PressableScale>
    </View>
  );

  const vollbild = bildUrl ? (
    <Modal visible={gross} transparent animationType="fade" onRequestClose={() => setGross(false)} statusBarTranslucent>
      <View style={[styles.vollbild, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.vollKopf}>
          <View style={{ flex: 1 }}>
            <Text style={styles.vollTitel} numberOfLines={1}>{titel}</Text>
            <Text style={styles.vollUnter} numberOfLines={1}>{untertitel}</Text>
          </View>
          <PressableScale onPress={() => setGross(false)} style={styles.rundHell} accessibilityLabel="Foto schließen">
            <Ionicons name="close" size={20} color="#1C1B19" />
          </PressableScale>
        </View>
        <Image source={{ uri: bildUrl }} style={styles.vollBild} resizeMode="contain" accessibilityLabel={`Foto zu ${titel}`} />
        <View style={styles.vollAktionen}>
          <Button label="Ändern" icon="camera-outline" variant="secondary" onPress={() => { setGross(false); waehlen(); }} style={{ flex: 1 }} />
          <Button label="Entfernen" icon="trash-outline" variant="danger" onPress={entfernen} style={{ flex: 1 }} />
        </View>
      </View>
    </Modal>
  ) : null;

  // Live mit Foto: das Foto füllt das Band, Live-Kennung und Timer liegen darauf.
  // Sonst sähe man ein hochgeladenes Foto erst, wenn der Abend vorbei ist.
  if (live && bildUrl) {
    return (
      <View style={[styles.liveFoto, { height: FOTO_HOEHE + insets.top, borderBottomColor: c.live }]}>
        {statusLeiste ? <StatusBar style="light" /> : null}
        <PressableScale onPress={() => setGross(true)} scaleTo={1} style={StyleSheet.absoluteFill} accessibilityLabel="Foto groß ansehen">
          <Image source={{ uri: bildUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          <Scrim top={0.45} bottom={0.85} />
        </PressableScale>
        {uploading ? (
          <View style={styles.ladenAufFoto} pointerEvents="none">
            <ActivityIndicator size="small" color="#FFFFFF" />
          </View>
        ) : null}
        <View style={[styles.knopfZeile, { top: insets.top + 8 }]} pointerEvents="box-none">
          <PressableScale onPress={onBack} style={[styles.rund, styles.rundGlasFoto]} accessibilityLabel="Zurück" hitSlop={6}>
            <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
          </PressableScale>
          <PhasenZeile {...phasen} farbe="#FFFFFF" punkt={c.liveAccent} aktivText={c.live} grund="foto" />
          <PressableScale onPress={onEdit} style={[styles.rund, styles.rundGlasFoto]} accessibilityLabel="Termin bearbeiten" hitSlop={6}>
            <Ionicons name="pencil" size={18} color="#FFFFFF" />
          </PressableScale>
        </View>
        <View style={[styles.liveFuss, styles.liveFussFoto]} pointerEvents="none">
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={styles.liveLabelZeile}>
              <PulseDot color={c.liveAccent} size={8} />
              <Text style={[styles.liveLabel, { color: "rgba(255,255,255,0.9)" }]}>Läuft gerade</Text>
            </View>
            <Text style={[styles.titel, { color: "#FFFFFF" }]} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE} accessibilityRole="header">{titel}</Text>
            <Text style={[styles.unter, { color: "rgba(255,255,255,0.88)" }]} numberOfLines={1}>{untertitel}</Text>
          </View>
          <LiveTimer start={live.start} now={live.now} style={[styles.liveTimer, { color: "#FFFFFF" }]} />
        </View>
        {vollbild}
      </View>
    );
  }

  if (live) {
    const dunkel = c.isDark;
    return (
      <View style={[styles.liveBand, { paddingTop: insets.top + 8, backgroundColor: c.live, borderBottomColor: c.liveEdge }]}>
        {statusLeiste ? <StatusBar style="light" /> : null}
        <View style={[styles.liveRing, { borderColor: "rgba(255,255,255,0.07)" }]} pointerEvents="none" />
        <View style={styles.liveKnoepfe}>
          <PressableScale onPress={onBack} style={[styles.rund, dunkel && styles.rundDunkel]} accessibilityLabel="Zurück" hitSlop={6}>
            <Ionicons name="chevron-back" size={20} color={dunkel ? c.onLive : c.textDark} />
          </PressableScale>
          <PhasenZeile {...phasen} farbe={c.onLive} punkt={c.liveAccent} aktivText={c.live} grund="farbe" />
          <PressableScale
            onPress={() => (bildUrl ? setGross(true) : waehlen())}
            style={[styles.rund, styles.rundGlas]}
            accessibilityLabel={bildUrl ? "Foto ansehen" : "Foto hinzufügen"}
            disabled={uploading}
          >
            {uploading ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="camera-outline" size={19} color={c.onLive} />}
          </PressableScale>
        </View>
        <View style={styles.liveFuss}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={styles.liveLabelZeile}>
              <PulseDot color={c.liveAccent} size={8} />
              <Text style={[styles.liveLabel, { color: c.heroBlueSub }]}>Läuft gerade</Text>
            </View>
            <Text style={[styles.titel, { color: c.onLive }]} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE} accessibilityRole="header">{titel}</Text>
            <Text style={[styles.unter, { color: c.liveSub }]} numberOfLines={1}>{untertitel}</Text>
          </View>
          <LiveTimer start={live.start} now={live.now} style={[styles.liveTimer, { color: c.onLive }]} />
        </View>
        {vollbild}
      </View>
    );
  }

  if (bildUrl) {
    return (
      <View style={{ height: FOTO_HOEHE + insets.top, backgroundColor: c.textDark }}>
        {statusLeiste ? <StatusBar style="light" /> : null}
        <PressableScale onPress={() => setGross(true)} scaleTo={1} style={StyleSheet.absoluteFill} accessibilityLabel="Foto groß ansehen">
          <Image source={{ uri: bildUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          <Scrim top={0.45} bottom={0.8} />
        </PressableScale>
        {uploading ? (
          <View style={styles.ladenAufFoto} pointerEvents="none">
            <ActivityIndicator size="small" color="#FFFFFF" />
          </View>
        ) : null}
        {knoepfe}
        <View style={styles.titelAufFoto} pointerEvents="none">
          <Text style={[styles.titel, { color: "#FFFFFF" }]} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE} accessibilityRole="header">{titel}</Text>
          <Text style={[styles.unter, { color: "rgba(255,255,255,0.88)" }]} numberOfLines={1}>{untertitel}</Text>
        </View>

        {vollbild}
      </View>
    );
  }

  // Ohne Foto: Standardmotiv in Markenblau (Stammtisch), Preußischblau (Veranstaltung)
  // bzw. Senf (danach), im Dunkeln eine Stufe tiefer.
  const dunkel = c.isDark;
  const blau = motiv.flaeche === "blau";
  const event = motiv.flaeche === "event";
  const flaeche = blau
    ? { bg: c.heroBlue, kante: c.heroBlueEdge, text: c.onHeroBlue, sub: c.heroBlueSub, ring: "rgba(255,255,255,0.08)" }
    : event
      ? { bg: c.event, kante: "transparent", text: c.onEvent, sub: c.eventSub, ring: "rgba(255,255,255,0.06)" }
      : { bg: c.mustardSoft, kante: c.mustardEdge, text: c.textDark, sub: c.mustardText, ring: dunkel ? "rgba(255,255,255,0.05)" : "rgba(122,94,28,0.08)" };
  const farbig = blau || event;
  const hellerText = farbig || dunkel;
  return (
    <View style={[styles.motiv, { height: MOTIV_HOEHE + insets.top, backgroundColor: flaeche.bg, borderBottomColor: flaeche.kante }]}>
      {statusLeiste ? <StatusBar style={hellerText ? "light" : "dark"} /> : null}
      <View style={[styles.motivRing, { borderColor: flaeche.ring }]} pointerEvents="none" />
      <View style={[styles.knopfZeile, { top: insets.top + 8 }]} pointerEvents="box-none">
        <PressableScale onPress={onBack} style={[styles.rund, styles.rundGlasMotiv]} accessibilityLabel="Zurück" hitSlop={6}>
          <Ionicons name="chevron-back" size={20} color={flaeche.text} />
        </PressableScale>
        <PhasenZeile {...phasen} farbe={flaeche.text} punkt={farbig ? c.mustard : flaeche.text} aktivText={blau ? c.heroBlue : event ? c.event : "#1C1B19"} grund={farbig ? "farbe" : "hell"} />
        <PressableScale onPress={onEdit} style={[styles.rund, styles.rundGlasMotiv]} accessibilityLabel="Termin bearbeiten" hitSlop={6}>
          <Ionicons name="pencil" size={18} color={flaeche.text} />
        </PressableScale>
      </View>
      {/* Foto hinzufügen unten rechts neben dem Titel, damit oben Platz für die Phasen bleibt. */}
      <PressableScale onPress={waehlen} style={[styles.kameraUnten, styles.rundGlasMotiv]} disabled={uploading} accessibilityLabel="Foto zum Termin hinzufügen" hitSlop={6}>
        {uploading ? <ActivityIndicator size="small" color={flaeche.text} /> : <Ionicons name="camera-outline" size={19} color={flaeche.text} />}
      </PressableScale>
      <View style={[styles.titelAufFoto, { right: 72 }]}>
        <Text style={[styles.titel, { color: flaeche.text }]} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE} accessibilityRole="header">{titel}</Text>
        <Text style={[styles.unter, { color: flaeche.sub }]} numberOfLines={1}>{untertitel}</Text>
      </View>
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    knopfZeile: { position: "absolute", left: 16, right: 16, flexDirection: "row", justifyContent: "space-between", alignItems: "center", zIndex: 2 },
    rund: {
      width: 44, height: 44, borderRadius: 22, backgroundColor: c.card, alignItems: "center", justifyContent: "center",
      borderWidth: StyleSheet.hairlineWidth, borderColor: c.hairline,
    },
    rundHell: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
    // Beim Ersetzen des Fotos: Ladeanzeige mitten auf dem alten Bild.
    ladenAufFoto: {
      position: "absolute", alignSelf: "center", top: "45%", width: 44, height: 44, borderRadius: 22,
      backgroundColor: "rgba(20,18,16,0.55)", alignItems: "center", justifyContent: "center",
    },
    liveBand: { overflow: "hidden", paddingBottom: 16, borderBottomWidth: 1 },
    liveRing: { position: "absolute", width: 300, height: 300, borderRadius: 150, borderWidth: 44, right: -90, top: -70 },
    liveKnoepfe: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, height: 44 },
    liveFuss: { flexDirection: "row", alignItems: "flex-end", gap: 12, paddingHorizontal: 20, marginTop: 52 },
    liveLabelZeile: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 2 },
    liveLabel: { ...TYPE.label },
    liveTimer: { fontSize: 36, lineHeight: 40, letterSpacing: -1 },
    // Live mit Foto: unten eine Kante in Live-Grün, damit der Abend als „läuft" erkennbar bleibt.
    liveFoto: { backgroundColor: c.textDark, borderBottomWidth: 4 },
    liveFussFoto: { position: "absolute", left: 0, right: 0, bottom: 14, marginTop: 0 },
    kameraUnten: {
      position: "absolute", right: 16, bottom: 14, width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center",
      borderWidth: StyleSheet.hairlineWidth,
    },
    rundGlasFoto: { backgroundColor: "rgba(20,18,16,0.38)", borderColor: "rgba(255,255,255,0.22)" },
    rundDunkel: { backgroundColor: "rgba(255,255,255,0.08)", borderColor: "rgba(255,255,255,0.12)" },
    rundGlas: { backgroundColor: "rgba(255,255,255,0.12)", borderColor: "transparent" },
    titelAufFoto: { position: "absolute", left: 20, right: 20, bottom: 14 },
    titel: { ...TYPE.title, fontSize: 26, color: c.textDark },
    unter: { fontFamily: FONT.w600, fontSize: 13, color: c.textMuted, marginTop: 2 },
    motiv: { overflow: "hidden", borderBottomWidth: 1 },
    motivRing: { position: "absolute", width: 220, height: 220, borderRadius: 110, borderWidth: 34, right: -80, top: -80 },
    rundGlasMotiv: { backgroundColor: "rgba(255,255,255,0.16)", borderColor: "rgba(255,255,255,0.18)" },
    vollbild: { flex: 1, backgroundColor: "rgba(12,11,10,0.94)", paddingHorizontal: 16, gap: 16 },
    vollKopf: { flexDirection: "row", alignItems: "center", gap: 12 },
    vollTitel: { fontFamily: FONT.w700, fontSize: 17, color: "#FFFFFF" },
    vollUnter: { fontFamily: FONT.w600, fontSize: 13, color: "rgba(255,255,255,0.7)" },
    vollBild: { flex: 1, width: "100%", borderRadius: RADIUS.md },
    vollAktionen: { flexDirection: "row", gap: 10 },
  });
