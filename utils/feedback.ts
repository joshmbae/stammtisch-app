import { Platform } from "react-native";
import Constants from "expo-constants";
import { supabase } from "./supabase";
import { istZuVieleVersuche } from "./pin";

export type FeedbackArt = "fehler" | "idee" | "sonstiges";

/** Gleiche Grenze wie in der Datenbank (supabase/migrations/2026-12-21-feedback.sql). */
export const FEEDBACK_MAX = 2000;

/** Grobe Prüfung gegen Tippfehler, gleich streng wie in der Datenbank. */
export const istEmail = (text: string) => text.trim().length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());

/**
 * Schickt Feedback an den Entwickler der App. `memberId` nur mitgeben, wenn
 * die Person das ausdrücklich eingeschaltet hat; sonst gehen nur Text,
 * App-Version und Plattform mit. `email` nur, wenn sie für eine Antwort
 * eingetragen wurde. Aus der App ist Feedback nicht lesbar.
 */
export async function feedbackSenden(art: FeedbackArt, text: string, opts: { memberId?: string; email?: string } = {}): Promise<void> {
  const { error } = await supabase.rpc("rpc_feedback_senden", {
    p_art: art,
    p_text: text.trim(),
    p_app_version: Constants.expoConfig?.version ?? null,
    p_plattform: `${Platform.OS} ${Platform.Version ?? ""}`.trim(),
    p_member_id: opts.memberId ?? null,
    p_email: opts.email?.trim() || null,
  });
  if (istZuVieleVersuche(error)) throw new Error("Das war gerade viel Feedback. Bitte in 15 Minuten noch einmal.");
  if (error) throw new Error("Dein Text ist noch da. Prüf dein Netz und versuch’s nochmal.");
}
