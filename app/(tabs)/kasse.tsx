import React, { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { KassenEintrag, StrafLog } from "../../types";
import { useKasse } from "../../utils/useKasse";
import { displayName } from "../../utils/format";
import LoadingSpinner from "../../components/LoadingSpinner";
import ErrorState from "../../components/ErrorState";
import OfflineBanner from "../../components/OfflineBanner";
import { HeaderIconButton, Screen, ScreenHeader, SegmentedTabs } from "../../components/ui";
import { UebersichtTab } from "../../components/kasse/UebersichtTab";
import { StrafenTab } from "../../components/kasse/StrafenTab";
import { RechnungenTab } from "../../components/kasse/RechnungenTab";
import { EintragSheet, StrafeSheet } from "../../components/kasse/DetailSheets";
import { useStrafenAktiv } from "../../utils/strafenSchalter";
import { BuchungSheet, BuchungsArt } from "../../components/kasse/BuchungSheet";

type Tab = "uebersicht" | "strafen" | "rechnungen";

/**
 * Alles Geld an einem Ort: Übersicht (Stand, offene Posten, Verlauf),
 * Strafen und Stammtischrechnungen. Neues kommt immer über das „+".
 *
 * Deep-Links: ?tab=strafen&memberId=… · ?eintragId=… (Details) ·
 * ?neu=abendkosten&terminId=… (Rechnung zum Termin) ·
 * ?rechnungId=… (Rechnungen-Tab, diese Rechnung oben hervorgehoben).
 */
export default function KasseScreen() {
  const params = useLocalSearchParams<{ tab?: string; memberId?: string; eintragId?: string; neu?: string; terminId?: string; rechnungId?: string }>();
  const kasse = useKasse();
  const [tabGewaehlt, setTab] = useState<Tab>("uebersicht");
  // Ohne Strafen (Einstellungen) gibt es keinen Strafen-Tab, auch nicht über Links.
  const mitStrafen = useStrafenAktiv();
  const tab: Tab = !mitStrafen && tabGewaehlt === "strafen" ? "uebersicht" : tabGewaehlt;
  const [filter, setFilter] = useState<string | null>(null);
  const [eintrag, setEintrag] = useState<KassenEintrag | null>(null);
  /** Rechnung, die vom Termin aus geöffnet wurde: steht im Rechnungen-Tab oben. */
  const [rechnungFokus, setRechnungFokus] = useState<string | null>(null);
  /** Eintrag aus einer Push: erst öffnen, wenn er geladen ist (die Liste ist oft noch die alte). */
  const [eintragWartet, setEintragWartet] = useState<string | null>(null);
  const [strafe, setStrafe] = useState<StrafLog | null>(null);
  const [buchung, setBuchung] = useState<{ art?: BuchungsArt; terminId?: string } | null>(null);

  // Parameter aus Links und Pushes einmal anwenden, dann aus der URL nehmen,
  // damit ein späterer Tab-Wechsel nicht wieder dorthin springt.
  useEffect(() => {
    if (kasse.loading) return;
    const { tab: t, memberId, eintragId, neu, terminId, rechnungId } = params;
    if (!t && !memberId && !eintragId && !neu && !rechnungId) return;
    if (t === "strafen" || t === "rechnungen" || t === "uebersicht") setTab(t);
    if (memberId) { setTab("strafen"); setFilter(memberId); }
    if (eintragId) setEintragWartet(eintragId);
    if (rechnungId) { setTab("rechnungen"); setRechnungFokus(rechnungId); }
    if (neu === "abendkosten" || neu === "einnahme" || neu === "ausgabe" || (neu === "strafe" && mitStrafen)) setBuchung({ art: neu, terminId });
    router.setParams({ tab: undefined, memberId: undefined, eintragId: undefined, neu: undefined, terminId: undefined, rechnungId: undefined });
  }, [kasse.loading, params.tab, params.memberId, params.eintragId, params.neu, params.rechnungId]);

  useEffect(() => {
    const e = eintragWartet ? kasse.eintraege.find((x) => x.id === eintragWartet) : undefined;
    if (!e) return;
    setEintragWartet(null);
    setEintrag(e);
    if (e.typ === "abendkosten") setTab("rechnungen");
  }, [eintragWartet, kasse.eintraege]);

  // Unter dem Titel: wer die Kasse führt (statt des Anmeldenamens des Stammtischs).
  const kassenwarte = kasse.members.filter((m) => m.rollen?.some((r) => /kasse/i.test(r)));
  const ichBinKassenwart = kassenwarte.some((m) => m.id === kasse.activeMemberId);
  const untertitel = ichBinKassenwart
    ? "Du bist Kassenwart"
    : kassenwarte.length > 0 ? `Kassenwart: ${kassenwarte.map(displayName).join(", ")}` : "";
  const offeneStrafen = kasse.strafen.filter((l) => !l.beglichen).length;

  return (
    <Screen
      withNav
      refreshing={kasse.refreshing}
      onRefresh={kasse.onRefresh}
      header={
        <ScreenHeader
          title="Kasse"
          subtitle={untertitel || undefined}
          right={<HeaderIconButton icon="add" label="Neue Buchung" onPress={() => setBuchung({ art: tab === "strafen" ? "strafe" : tab === "rechnungen" ? "abendkosten" : "einnahme" })} />}
        />
      }
    >
      <OfflineBanner />
      {kasse.loading ? (
        <LoadingSpinner />
      ) : kasse.error ? (
        <ErrorState message={kasse.error} onRetry={kasse.retry} />
      ) : (
        <>
          <SegmentedTabs
            variant="blue"
            value={tab}
            // Hervorhebung gilt nur für den Sprung vom Termin aus.
            onChange={(t) => { setTab(t); setRechnungFokus(null); }}
            items={[
              { key: "uebersicht" as Tab, label: "Übersicht" },
              ...(mitStrafen ? [{ key: "strafen" as Tab, label: offeneStrafen ? `Strafen · ${offeneStrafen}` : "Strafen" }] : []),
              { key: "rechnungen" as Tab, label: "Rechnungen" },
            ]}
          />
          {tab === "uebersicht" ? (
            <UebersichtTab kasse={kasse} onStrafen={() => setTab("strafen")} onRechnungen={() => setTab("rechnungen")} onEintrag={setEintrag} />
          ) : null}
          {tab === "strafen" ? <StrafenTab kasse={kasse} filter={filter} onFilter={setFilter} onStrafe={setStrafe} /> : null}
          {tab === "rechnungen" ? <RechnungenTab kasse={kasse} onEintrag={setEintrag} fokus={rechnungFokus} /> : null}
        </>
      )}

      <EintragSheet eintrag={eintrag} kasse={kasse} onClose={() => setEintrag(null)} />
      <StrafeSheet strafe={strafe} kasse={kasse} onClose={() => setStrafe(null)} />
      <BuchungSheet visible={!!buchung} kasse={kasse} start={buchung ?? undefined} onClose={() => setBuchung(null)} />
    </Screen>
  );
}
