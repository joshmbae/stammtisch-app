import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import * as ImagePicker from "expo-image-picker";

import { showAlert } from "../utils/alert";
import { StammtischVerordnung, Spiel, SPIEL_VORLAGEN, StrafKategorieDef } from "../types";
import { loadVerordnung, saveVerordnung, uploadStammtischLogo, loadSpiele, loadStrafKategorien, loadStrichliste, loadEinladungscode, loadAnmeldename, deleteStammtisch, instantiateSpielVorlage, bilderLoeschen, loadMembers, loadTermine } from "../utils/storage";
import { hashStammtischPassword } from "../utils/pin";
import { displayName, formatGruendungMonat } from "../utils/format";
import { useScreenLoad } from "../utils/useScreenLoad";
import { nurAdminText, useAdmin } from "../utils/useAdmin";
import { FONT, TYPE, ThemeColors } from "../constants/design";
import { ERSCHEINUNGSBILD_OPTIONEN, useTheme, useThemedStyles } from "../contexts/ThemeContext";
import { useStammtisch } from "../contexts/StammtischContext";
import { useSession } from "../contexts/SessionContext";
import LoadingSpinner from "../components/LoadingSpinner";
import ErrorState from "../components/ErrorState";
import StammtischLogo from "../components/StammtischLogo";
import { Avatar, FormSection, ListGroup, ListRow, PressableScale, Screen, ScreenHeader, SegmentedTabs, ToggleRow } from "../components/ui";
import { SatzungSheet } from "../components/einstellungen/SatzungSheet";
import {
  FeldDef,
  FeldSheet,
  GruendungSheet,
  LoeschenSheet,
  LogoSheet,
  RollenPills,
  RollenSheet,
  SpielWahlSheet,
} from "../components/einstellungen/EinstellungenSheets";
import { SYMBOL } from "../constants/symbole";
import { StrichlisteSheet } from "../components/einstellungen/StrichlisteSheet";
import { EinladungSheet, PasswortSheet } from "../components/einstellungen/ZugangSheets";
import { normalisiereZahlungsLink, zahlungsAnbieter } from "../utils/zahlungslink";


type Offen = "name" | "treffpunkt" | "tag" | "zahlung" | "gruendung" | "logo" | "satzung" | "rollen" | "spiel" | "strichliste" | "einladung" | "passwort" | "loeschen" | null;

/**
 * Einstellungen als Liste: jede Zeile öffnet ein Sheet, das seinen Teil
 * sofort speichert. So gibt es keinen ungespeicherten Zustand, der beim
 * Zurückgehen verloren gehen könnte.
 */
export default function EinstellungenScreen() {
  const { colors: c, preference, setPreference } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [verordnung, setVerordnung] = useState<StammtischVerordnung>({ name: "Mein Stammtisch", regeln: [] });
  const [spiele, setSpiele] = useState<Spiel[]>([]);
  const [strafKategorien, setStrafKategorien] = useState<StrafKategorieDef[]>([]);
  const [offen, setOffen] = useState<Offen>(null);
  /** Anzahl der Einträge auf der Strichliste (für die Zeile). */
  const [striche, setStriche] = useState(0);
  const [code, setCode] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [activatingSpiel, setActivatingSpiel] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { stammtischId, clearStammtisch, stammtischName, stammtischVerlassen } = useStammtisch();
  const admin = useAdmin();
  const { nurAdmin } = admin;
  const { activeMember, clearSession } = useSession();

  const { loading, error, retry } = useScreenLoad(async () => {
    const [v, s, k, strich] = await Promise.all([loadVerordnung(), loadSpiele(), loadStrafKategorien(), loadStrichliste()]);
    // Code nebenbei laden; offline bleibt die Zeile einfach ohne Wert.
    loadEinladungscode().then(setCode).catch(() => {});
    setVerordnung(v);
    setSpiele(s);
    setStrafKategorien(k);
    setStriche(strich?.eintraege.length ?? 0);
  }, []);

  /** Speichert einen Teil der Verordnung; false bei Fehler (Sheet bleibt dann offen). */
  async function speichern(partial: Partial<StammtischVerordnung>): Promise<boolean> {
    try {
      // Frisch laden, damit parallel geänderte Einstellungen nicht überschrieben werden.
      const updated = { ...(await loadVerordnung()), ...partial };
      await saveVerordnung(updated);
      setVerordnung(updated);
      return true;
    } catch (e: any) {
      showAlert("Fehler", "Speichern fehlgeschlagen: " + (e?.message ?? "Unbekannter Fehler.") + "\n\nBitte nochmal versuchen.");
      return false;
    }
  }

  /** Strafen ein- oder ausschalten. Beim Ausschalten kurz sagen, was passiert – nichts wird gelöscht. */
  function strafenUmschalten(an: boolean) {
    if (an) { speichern({ tabStrafenAktiv: true }); return; }
    showAlert(
      "Strafen ausschalten?",
      "Dann gibt es in der App keine Strafen mehr: nicht am Abend, nicht in Kasse, Bilanz und Tabelle. Schon erfasste Strafen bleiben gespeichert und sind wieder da, wenn ihr sie einschaltet.",
      [
        { text: "Abbrechen", style: "cancel" },
        { text: "Ausschalten", onPress: () => { speichern({ tabStrafenAktiv: false }); } },
      ],
    );
  }

  async function handleSelectSpiel(spiel: Spiel | null) {
    setActivatingSpiel(spiel?.id ?? "none");
    try {
      await speichern({ aktivesSpielId: spiel?.id });
    } finally {
      setActivatingSpiel(null);
    }
  }

  async function handleActivateVorlage(vorlage: (typeof SPIEL_VORLAGEN)[number]) {
    setActivatingSpiel(vorlage.name);
    try {
      const spiel = await instantiateSpielVorlage(vorlage);
      setSpiele((prev) => [...prev, spiel]);
      await speichern({ aktivesSpielId: spiel.id });
    } catch (e: any) {
      showAlert("Fehler", "Spiel-Vorlage konnte nicht angelegt werden: " + (e?.message ?? "Unbekannter Fehler."));
    } finally {
      setActivatingSpiel(null);
    }
  }

  async function pickLogo() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      showAlert("Kein Zugriff", "Bitte erlaube den Zugriff auf die Fotobibliothek in den Einstellungen.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: "images",
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (result.canceled || !stammtischId) return;
    setUploadingLogo(true);
    try {
      const alt = verordnung.logoUrl;
      const url = await uploadStammtischLogo(stammtischId, result.assets[0].uri);
      if (await speichern({ logoUrl: url })) {
        setOffen(null);
        await bilderLoeschen([alt]);
      }
    } catch {
      showAlert("Fehler", "Logo konnte nicht hochgeladen werden.");
    } finally {
      setUploadingLogo(false);
    }
  }

  function removeLogo() {
    showAlert("Logo entfernen?", "Dann wird wieder das Standard-Logo gezeigt.", [
      { text: "Abbrechen", style: "cancel" },
      { text: "Entfernen", style: "destructive", onPress: async () => {
        const alt = verordnung.logoUrl;
        if (await speichern({ logoUrl: undefined })) {
          setOffen(null);
          await bilderLoeschen([alt]);
        }
      } },
    ]);
  }

  function handleDeleteStammtisch(passwort: string) {
    if (!stammtischId || !passwort) {
      showAlert("Passwort fehlt", "Bitte das Stammtisch-Passwort eingeben.");
      return;
    }
    showAlert(
      "Stammtisch endgültig löschen?",
      "Alle Daten – Mitglieder, Termine, Kasse, Strafen, Protokolle – werden für alle unwiderruflich gelöscht. Das kann nicht rückgängig gemacht werden.",
      [
        { text: "Abbrechen", style: "cancel" },
        {
          text: "Endgültig löschen",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            try {
              // Der Hash hängt am Anmeldenamen, nicht am (änderbaren) Anzeigenamen.
              const passwordHash = await hashStammtischPassword(await loadAnmeldename(), passwort);
              // Bilder vorher einsammeln: nach dem Löschen sind die Verweise weg.
              const [ms, ts] = await Promise.all([loadMembers().catch(() => []), loadTermine().catch(() => [])]);
              const bilder = [verordnung.logoUrl, ...ms.map((m) => m.photoUri), ...ts.map((t) => t.bildUrl)];
              const ok = await deleteStammtisch(stammtischId, passwordHash);
              if (!ok) {
                showAlert("Falsches Passwort", "Der Stammtisch wurde nicht gelöscht.");
                return;
              }
              await bilderLoeschen(bilder);
              setOffen(null);
              await clearSession();
              await clearStammtisch();
              router.replace("/stammtisch-waehlen");
            } catch {
              showAlert("Fehler", "Stammtisch konnte nicht gelöscht werden.");
            } finally {
              setDeleting(false);
            }
          },
        },
      ]
    );
  }

  if (loading) return <LoadingSpinner />;
  if (error) return <ErrorState message={error} onRetry={retry} />;

  const v = verordnung;
  const regeln = v.regeln.filter((r) => r.trim()).length;
  const rollen = v.rollenOptionen ?? [];
  const manuelleKategorien = strafKategorien.filter((k) => !k.spielEreignisTypId).length;
  const strafenAn = v.tabStrafenAktiv !== false;
  const aktivesSpiel = spiele.find((s) => s.id === v.aktivesSpielId);
  const tagZeit = [v.stammtischTag, v.stammtischzeit].filter(Boolean).join(", ");
  const version = Constants.expoConfig?.version;

  const feldSheet = (key: "name" | "treffpunkt" | "tag" | "zahlung"): { title: string; felder: FeldDef[]; hinweis?: string } => {
    if (key === "zahlung") return {
      title: "Zahlungslink",
      hinweis: "Wohin ihr Strafen zahlt, z. B. euer PayPal-Pool. Beim Begleichen fragt die App, ob man dorthin möchte. Leer lassen, um den Link zu entfernen.",
      felder: [{ key: "zahlungsLink", label: "Link", value: v.zahlungsLink, placeholder: "https://www.paypal.com/pool/…" }],
    };
    if (key === "name") return { title: "Name", felder: [{ key: "name", label: "Name des Stammtischs", value: v.name, placeholder: "z. B. Die Hellen", pflicht: true }] };
    if (key === "treffpunkt") return { title: "Treffpunkt", felder: [{ key: "treffpunkt", label: "Treffpunkt", value: v.treffpunkt, placeholder: "z. B. Gasthof Zum Wirt, hinten links" }] };
    return {
      title: "Stammtischtag",
      felder: [
        { key: "stammtischTag", label: "Tag", value: v.stammtischTag, placeholder: "Jeden Donnerstag" },
        { key: "stammtischzeit", label: "Uhrzeit", value: v.stammtischzeit, placeholder: "19:30 Uhr" },
      ],
    };
  };
  const offenesFeld = offen === "name" || offen === "treffpunkt" || offen === "tag" || offen === "zahlung" ? feldSheet(offen) : null;

  return (
    <Screen
      header={
        <ScreenHeader
          back
          title="Einstellungen"
          subtitle={[v.name, v.gruendungsjahr ? `seit ${v.gruendungsjahr.slice(0, 4)}` : null].filter(Boolean).join(" · ")}
        />
      }
      contentStyle={{ gap: 18 }}
    >
      {/* Wer hier was ändern darf: ohne Admin alle, sonst nur Admins (utils/useAdmin.ts). */}
      {!admin.gibtAdmins ? (
        <View style={[styles.adminHinweis, { backgroundColor: c.mustardSoft }]}>
          <Text style={[styles.adminHinweisText, { color: c.textDark }]}>
            {activeMember
              ? "Noch kein Admin: Gerade darf jede:r alles ändern. Admin wirst du in deinem Profil (Bearbeiten → „Admin“, mit PIN) – dann darfst nur du Einstellungen ändern."
              : "Noch kein Admin: Gerade darf jede:r alles ändern. Leg dich zuerst als Mitglied an – dabei kannst du gleich Admin werden."}
          </Text>
          {activeMember ? (
            <PressableScale onPress={() => router.push(`/member/edit/${activeMember.id}`)} style={styles.adminLink} accessibilityRole="link">
              <Text style={[styles.adminLinkText, { color: c.blue }]}>Jetzt Admin werden</Text>
              <Ionicons name="chevron-forward" size={14} color={c.blue} />
            </PressableScale>
          ) : null}
        </View>
      ) : !admin.istAdmin ? (
        <View style={[styles.adminHinweis, { backgroundColor: c.cardAlt }]}>
          <Text style={[styles.adminHinweisText, { color: c.textMid }]}>{`Ansehen ja, ändern nein. ${nurAdminText(admin.admins)}`}</Text>
        </View>
      ) : null}
      <FormSection title="Stammtisch">
        <ListGroup>
          <ListRow title="Name" value={v.name} emoji={SYMBOL.name} ton="blue" onPress={() => nurAdmin(() => setOffen("name"))} />
          <ListRow
            title="Logo"
            emoji={SYMBOL.logo}
            ton="blue"
            onPress={() => nurAdmin(() => setOffen("logo"))}
            accessibilityLabel={v.logoUrl ? "Logo ändern" : "Logo hochladen"}
            right={
              <View style={styles.rechts}>
                <StammtischLogo size={32} uri={v.logoUrl} />
                <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
              </View>
            }
          />
          <ListRow title="Treffpunkt" value={v.treffpunkt || "fehlt"} emoji={SYMBOL.treffpunkt} ton="blue" onPress={() => nurAdmin(() => setOffen("treffpunkt"))} />
          <ListRow title="Stammtischtag" value={tagZeit || "fehlt"} emoji={SYMBOL.stammtischtag} ton="blue" onPress={() => nurAdmin(() => setOffen("tag"))} />
          <ListRow
            title="Gegründet"
            value={v.gruendungsjahr ? formatGruendungMonat(v.gruendungsjahr) : "fehlt"}
            emoji={SYMBOL.gegruendet}
            ton="blue"
            onPress={() => nurAdmin(() => setOffen("gruendung"))}
          />
        </ListGroup>
      </FormSection>

      <FormSection title="Regeln & Rollen">
        <ListGroup>
          <ListRow
            title="Satzung bearbeiten"
            value={regeln ? `${regeln} ${regeln === 1 ? "Regel" : "Regeln"}` : "noch leer"}
            emoji={SYMBOL.satzung}
            ton="mustard"
            onPress={() => nurAdmin(() => setOffen("satzung"))}
          />
          <View>
            <ListRow title="Rollen" value={String(rollen.length)} emoji={SYMBOL.rollen} ton="mustard" onPress={() => nurAdmin(() => setOffen("rollen"))} accessibilityLabel={`Rollen: ${rollen.join(", ") || "keine"}`} />
            {rollen.length > 0 ? (
              <View style={styles.rollen} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <RollenPills rollen={rollen} />
              </View>
            ) : null}
          </View>
        </ListGroup>
      </FormSection>

      <FormSection title={strafenAn ? "Strafen, Spiele & Strichliste" : "Spiele & Strichliste"}>
        <ListGroup>
          {/* Hauptschalter: ohne Strafen verschwinden sie überall in der App (utils/strafenSchalter.ts). */}
          <ToggleRow
            title="Strafen"
            subtitle={strafenAn ? "Am Abend, in Kasse, Bilanz und Tabelle" : "Aus – eure Runde kommt ohne aus"}
            emoji={SYMBOL.strafenkatalog}
            ton="coral"
            value={strafenAn}
            onValueChange={(an) => nurAdmin(() => strafenUmschalten(an))}
          />
          {strafenAn ? (
            <>
              <ListRow
                title="Strafenkatalog"
                value={`${manuelleKategorien} ${manuelleKategorien === 1 ? "Kategorie" : "Kategorien"}`}
                emoji={SYMBOL.liveErfassen}
                ton="coral"
                onPress={() => nurAdmin(() => router.push("/strafen-kategorien"))}
              />
              <ListRow
                title="Zahlungslink"
                value={v.zahlungsLink ? zahlungsAnbieter(v.zahlungsLink) : "keiner"}
                emoji={SYMBOL.einnahme}
                ton="green"
                onPress={() => nurAdmin(() => setOffen("zahlung"))}
              />
            </>
          ) : null}
          <ListRow
            title="Spiele"
            value={aktivesSpiel ? `${aktivesSpiel.name} aktiv` : "kein Spiel"}
            emoji={SYMBOL.spiele}
            ton="mustard"
            onPress={() => nurAdmin(() => setOffen("spiel"))}
          />
          <ListRow
            title="Strichliste"
            value={striche ? `${striche} ${striche === 1 ? "Eintrag" : "Einträge"}` : "leer"}
            emoji={SYMBOL.strichliste}
            ton="blue"
            onPress={() => nurAdmin(() => setOffen("strichliste"))}
          />
        </ListGroup>
      </FormSection>

      {/* Zugang: Code sehen alle (zum Weitergeben), Passwort ändern nur Admins. */}
      <FormSection title="Zugang">
        <ListGroup>
          <ListRow
            title="Einladungscode"
            value={code ?? "…"}
            emoji={SYMBOL.einladung}
            ton="blue"
            onPress={() => setOffen("einladung")}
            accessibilityLabel={code ? `Einladungscode ${code}` : "Einladungscode"}
          />
          <ListRow
            title="Passwort ändern"
            emoji={SYMBOL.pin}
            onPress={() => nurAdmin(() => setOffen("passwort"))}
          />
        </ListGroup>
      </FormSection>

      <FormSection title="Dieses Gerät">
        <ListGroup>
          <View style={styles.erscheinung}>
            <ListRow title="Erscheinungsbild" value={ERSCHEINUNGSBILD_OPTIONEN.find((e) => e.key === preference)?.label} emoji={SYMBOL.erscheinungsbild} />
            <SegmentedTabs variant="blue" items={ERSCHEINUNGSBILD_OPTIONEN} value={preference} onChange={setPreference} />
          </View>
          <ListRow
            title="Profil wechseln"
            emoji={SYMBOL.profilWechseln}
            onPress={() => router.push("/mitglied-waehlen")}
            accessibilityLabel={activeMember ? `Profil wechseln, angemeldet als ${displayName(activeMember)}` : "Profil wechseln"}
            right={
              <View style={styles.rechts}>
                {activeMember ? (
                  <>
                    <Avatar name={displayName(activeMember)} color={activeMember.avatarColor} photoUri={activeMember.photoUri} size={26} />
                    <Text style={styles.wert} numberOfLines={1}>{displayName(activeMember)}</Text>
                  </>
                ) : null}
                <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
              </View>
            }
          />
          {/* Abmelden vom Stammtisch: Die meisten haben nur einen, deshalb kein „wechseln“.
              Er bleibt auf dem Gerät gemerkt und ist auf der Anmeldung mit einem Tipp wieder offen. */}
          <ListRow
            title="Abmelden"
            subtitle={`${v.name || stammtischName || "Euer Stammtisch"} bleibt auf diesem Gerät gemerkt`}
            emoji={SYMBOL.abmelden}
            onPress={async () => { await stammtischVerlassen(v.name || stammtischName || "Unser Stammtisch"); router.replace("/stammtisch-waehlen"); }}
          />
        </ListGroup>
      </FormSection>

      <FormSection title="Hilfe">
        <ListGroup>
          <ListRow title="Feedback geben" subtitle="Fehler melden oder Idee schicken" emoji={SYMBOL.feedback} ton="blue" onPress={() => router.push("/feedback")} />
          <ListRow title="Tutorial erneut ansehen" emoji={SYMBOL.tutorial} ton="green" onPress={() => router.push("/onboarding-intro?replay=1")} />
        </ListGroup>
      </FormSection>

      <FormSection>
        <Text style={styles.gefahr} accessibilityRole="header">Gefahrenzone</Text>
        <ListGroup>
          <ListRow title="Stammtisch löschen" emoji={SYMBOL.loeschen} destructive onPress={() => nurAdmin(() => setOffen("loeschen"))} />
        </ListGroup>
      </FormSection>

      {version ? <Text style={styles.version}>DeinStammtisch {version}</Text> : null}

      <FeldSheet
        visible={!!offenesFeld}
        title={offenesFeld?.title ?? ""}
        felder={offenesFeld?.felder ?? []}
        onClose={() => setOffen(null)}
        onSave={(w) => {
          if (offen === "zahlung") {
            if (!w.zahlungsLink) return speichern({ zahlungsLink: "" });
            const link = normalisiereZahlungsLink(w.zahlungsLink);
            if (!link) {
              showAlert("Ungültiger Link", "Bitte einen https-Link eingeben, z. B. den Link zu eurem PayPal-Pool.");
              return Promise.resolve(false);
            }
            return speichern({ zahlungsLink: link });
          }
          return speichern(
            offen === "name"
              ? { name: w.name }
              : offen === "treffpunkt"
                ? { treffpunkt: w.treffpunkt || undefined }
                : { stammtischTag: w.stammtischTag || undefined, stammtischzeit: w.stammtischzeit || undefined }
          );
        }}
      />
      <GruendungSheet visible={offen === "gruendung"} value={v.gruendungsjahr} onClose={() => setOffen(null)} onSave={(g) => speichern({ gruendungsjahr: g })} />
      <LogoSheet visible={offen === "logo"} uri={v.logoUrl} uploading={uploadingLogo} onClose={() => setOffen(null)} onPick={pickLogo} onRemove={removeLogo} />
      <SatzungSheet
        visible={offen === "satzung"}
        regeln={v.regeln}
        sonstiges={v.sonstiges}
        onClose={() => setOffen(null)}
        onSave={(r, s) => speichern({ regeln: r, sonstiges: s })}
      />
      <RollenSheet visible={offen === "rollen"} rollen={rollen} onClose={() => setOffen(null)} onSave={(r) => speichern({ rollenOptionen: r })} />
      <EinladungSheet
        visible={offen === "einladung"}
        code={code}
        name={v.name || stammtischName || "Unser Stammtisch"}
        istAdmin={admin.darf}
        onClose={() => setOffen(null)}
        onNeuerCode={setCode}
      />
      <PasswortSheet visible={offen === "passwort"} onClose={() => setOffen(null)} />
      <StrichlisteSheet visible={offen === "strichliste"} onClose={() => setOffen(null)} onGeaendert={setStriche} />
      <SpielWahlSheet
        visible={offen === "spiel"}
        spiele={spiele}
        aktivesSpielId={v.aktivesSpielId}
        busyId={activatingSpiel}
        onClose={() => setOffen(null)}
        onSelect={handleSelectSpiel}
        onVorlage={handleActivateVorlage}
        onVerwalten={() => { setOffen(null); router.push("/spiele"); }}
      />
      <LoeschenSheet visible={offen === "loeschen"} busy={deleting} onClose={() => setOffen(null)} onDelete={handleDeleteStammtisch} />
    </Screen>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    adminLink: { flexDirection: "row", alignItems: "center", gap: 2, marginTop: 8, minHeight: 32 },
    adminLinkText: { fontFamily: FONT.w700, fontSize: 14 },
    rechts: { flexDirection: "row", alignItems: "center", gap: 8, maxWidth: "50%" },
    wert: { fontFamily: FONT.w600, fontSize: 15, color: c.textMuted, flexShrink: 1 },
    rollen: { paddingLeft: 46, paddingBottom: 14 },
    erscheinung: { paddingBottom: 12 },
    gefahr: { ...TYPE.label, color: c.dangerText, paddingHorizontal: 4 },
    adminHinweis: { borderRadius: 14, padding: 12 },
    adminHinweisText: { ...TYPE.caption, fontSize: 14, lineHeight: 19 },
    version: { ...TYPE.caption, fontSize: 13, color: c.textMuted, textAlign: "center" },
  });
