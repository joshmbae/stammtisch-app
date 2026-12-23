import { Share } from "react-native";
import { APP_STORE_URL, PLAY_STORE_URL } from "../constants/store";
import { loadEinladungscode } from "./storage";

/** „App laden“ mit den Links, die es wirklich gibt. */
const appLaden = [
  "App laden:",
  `iPhone: ${APP_STORE_URL}`,
  PLAY_STORE_URL ? `Android: ${PLAY_STORE_URL}` : "Android: bald im Play Store – bis dahin können wir dich eintragen",
];

/**
 * Einladung in die Runde über das Teilen-Menü (WhatsApp & Co.) – mit dem
 * Store-Link und dem Einladungscode, damit niemand das Passwort weitergeben muss. Klappt das
 * Laden des Codes nicht (offline), steht wie früher „Passwort bekommst du
 * von mir“ drin.
 */
export async function rundeEinladen(stammtischName: string): Promise<void> {
  let code: string | null = null;
  try {
    code = await loadEinladungscode();
  } catch {
    // ohne Code weiter
  }
  const text = code
    ? [
        `Komm in unseren Stammtisch „${stammtischName}“ in der App DeinStammtisch!`,
        "",
        ...appLaden,
        "",
        "So geht's:",
        "1. App öffnen und „Beitreten“ wählen",
        "2. „Mit Einladungscode beitreten“ antippen",
        `3. Code: ${code}`,
        "4. Dich in der Liste auswählen oder selbst anlegen",
      ]
    : [
        `Komm in unseren Stammtisch „${stammtischName}“ in der App DeinStammtisch!`,
        "",
        ...appLaden,
        "",
        "So geht's:",
        "1. App öffnen und „Beitreten“ wählen",
        `2. Name: ${stammtischName}`,
        "3. Passwort: bekommst du von mir",
        "4. Dich in der Liste auswählen oder selbst anlegen",
      ];
  try {
    await Share.share({ message: text.join("\n") });
  } catch {
    // Abgebrochen – nichts zu tun.
  }
}
