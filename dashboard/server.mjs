// Lokales Betreiber-Dashboard. Start: npm run dashboard
//
// Der geheime Supabase-Schlüssel umgeht RLS und sieht alles. Deshalb bleibt er
// in diesem Prozess: Der Server lauscht nur auf 127.0.0.1, der Browser bekommt
// ausgewertete Zahlen und das Feedback, nie den Schlüssel.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { werteAus } from "./auswertung.mjs";

const HIER = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.DASHBOARD_PORT ?? 4747);
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
const SCHEMAS = new Set(["public", "dev"]);
const STATUS = new Set(["neu", "eingeplant", "erledigt", "verworfen"]);
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function leseEnv(pfad) {
  const text = await readFile(pfad, "utf8").catch(() => "");
  return Object.fromEntries(
    [...text.matchAll(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/gm)].map(([, k, v]) => [k, v.replace(/^(["'])(.*)\1$/, "$2")]),
  );
}

class Meldung extends Error {
  constructor(status, text) {
    super(text);
    this.status = status;
  }
}

/** Bei jedem Aufruf neu gelesen: Schlüssel eintragen, Seite neu laden, fertig. */
async function zugang() {
  const app = await leseEnv(join(HIER, "..", ".env"));
  const eigen = await leseEnv(join(HIER, ".env.local"));
  const url = process.env.SUPABASE_URL ?? eigen.SUPABASE_URL ?? app.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? eigen.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Meldung(428, "Schlüssel fehlt");
  return { url: url.replace(/\/$/, ""), key };
}

async function rest(schema, pfad, { method = "GET", body, kopf = {} } = {}) {
  const { url, key } = await zugang();
  const antwort = await fetch(`${url}/rest/v1/${pfad}`, {
    method,
    signal: AbortSignal.timeout(15_000),
    headers: {
      apikey: key,
      // Alte service_role-Schlüssel sind JWTs und müssen auch hier stehen, neue (sb_secret_…) dürfen es nicht.
      ...(key.startsWith("eyJ") ? { authorization: `Bearer ${key}` } : {}),
      "accept-profile": schema,
      "content-profile": schema,
      ...(body ? { "content-type": "application/json" } : {}),
      ...kopf,
    },
    body: body && JSON.stringify(body),
  });
  if (!antwort.ok) {
    if (antwort.status === 401 || antwort.status === 403) throw new Meldung(502, "Supabase lehnt den Schlüssel ab.");
    throw new Meldung(502, `Supabase antwortet mit ${antwort.status}.`);
  }
  return antwort.status === 204 ? null : antwort.json();
}

/** Supabase liefert höchstens 1000 Zeilen pro Anfrage, deshalb seitenweise. */
async function alle(schema, tabelle, spalten, sortierung, filter = "") {
  const zeilen = [];
  for (;;) {
    const seite = await rest(
      schema,
      `${tabelle}?select=${spalten}&order=${sortierung}&limit=1000&offset=${zeilen.length}${filter}`,
    );
    zeilen.push(...seite);
    if (seite.length < 1000) return zeilen;
  }
}

/** Welche Commits gehören zu welchem Feedback? Steht als „Feedback-Id: …“ in der Commit-Nachricht. */
async function commits() {
  const { stdout } = await promisify(execFile)(
    "git",
    ["log", "--all", "--grep=^Feedback-Id:", "--format=%h%x1f%s%x1f%(trailers:key=Feedback-Id,valueonly,separator=%x2C)%x1e"],
    { cwd: HIER, maxBuffer: 10_000_000 },
  ).catch(() => ({ stdout: "" }));
  const m = {};
  for (const z of stdout.split("\x1e")) {
    const [hash, titel, liste] = z.trim().split("\x1f");
    for (const id of (liste ?? "").split(",").map((t) => t.trim()).filter((t) => UUID.test(t))) {
      (m[id] ??= []).push({ hash, titel });
    }
  }
  return m;
}

async function daten(schema, ohneEigene) {
  const beginn = Date.now();
  // Nur Spalten, die die Auswertung braucht: keine Namen, Geburtstage, Beträge oder Texte der Mitglieder.
  const [stammtische, members, termine, activity_log, stammtisch_access, push_tokens, fehlversuche, feedback, gebaut] =
    await Promise.all([
      alle(schema, "stammtische", "id,name,created_at", "id"),
      alle(schema, "members", "id,stammtisch_id,created_at", "id"),
      alle(schema, "termine", "stammtisch_id,datum,created_at,started_at,ended_at", "id"),
      alle(schema, "activity_log", "stammtisch_id,actor_member_id,action_type,created_at", "id"),
      alle(schema, "stammtisch_access", "stammtisch_id,created_at", "stammtisch_id,auth_user_id"),
      alle(schema, "push_tokens", "member_id,updated_at", "id"),
      alle(schema, "fehlversuche", "art,zeit", "zeit", "&art=neq.feedback"),
      alle(
        schema,
        "feedback",
        "id,created_at,art,text,app_version,plattform,email,status,members(name,spitzname),stammtische(name)",
        "created_at.desc,id",
      ),
      commits(),
    ]);
  const ergebnis = werteAus(
    { stammtische, members, termine, activity_log, stammtisch_access, push_tokens },
    { ohneEigene },
  );
  return {
    ...ergebnis,
    betrieb: {
      dauer: Date.now() - beginn,
      fehlversuche: fehlversuche.filter((f) => Date.now() - new Date(f.zeit) < 86_400_000).length,
    },
    feedback: feedback.map(({ members: m, stammtische: s, ...f }) => ({
      ...f,
      von: m ? m.spitzname || m.name : null,
      stammtisch: s?.name ?? null,
      commits: gebaut[f.id] ?? [],
    })),
  };
}

async function feedbackAendern(req) {
  // Nur die eigene Seite darf schreiben, keine fremde im selben Browser.
  if (!HOSTS.has((req.headers.origin ?? "").replace(/^http:\/\//, "")) || req.headers["content-type"] !== "application/json") {
    throw new Meldung(403, "Nicht erlaubt.");
  }
  let text = "";
  for await (const teil of req) {
    text += teil;
    if (text.length > 2000) throw new Meldung(413, "Zu lang.");
  }
  let e;
  try {
    e = JSON.parse(text);
  } catch {
    throw new Meldung(400, "Ungültige Anfrage.");
  }
  const { schema, id, status, emailLoeschen } = e ?? {};
  if (!SCHEMAS.has(schema) || !UUID.test(id ?? "")) throw new Meldung(400, "Ungültige Anfrage.");
  const body = emailLoeschen === true ? { email: null } : STATUS.has(status) ? { status } : null;
  if (!body) throw new Meldung(400, "Ungültige Anfrage.");
  const treffer = await rest(schema, `feedback?id=eq.${id}&select=id`, {
    method: "PATCH",
    body,
    kopf: { prefer: "return=representation" },
  });
  if (treffer.length !== 1) throw new Meldung(404, "Dieses Feedback gibt es nicht mehr.");
}

createServer(async (req, res) => {
  const sende = (status, typ, inhalt) => {
    res.writeHead(status, {
      "content-type": `${typ}; charset=utf-8`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "content-security-policy":
        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    });
    res.end(inhalt);
  };
  const json = (status, inhalt) => sende(status, "application/json", JSON.stringify(inhalt));
  try {
    // Schützt vor DNS-Rebinding: Fremde Domains, die auf 127.0.0.1 zeigen, kommen nicht durch.
    if (!HOSTS.has(req.headers.host)) throw new Meldung(403, "Nicht erlaubt.");
    const url = new URL(req.url, `http://${req.headers.host}`);
    const weg = `${req.method} ${url.pathname}`;
    if (weg === "GET /") return sende(200, "text/html", await readFile(join(HIER, "index.html")));
    if (weg === "GET /seite.js") return sende(200, "text/javascript", await readFile(join(HIER, "seite.js")));
    if (weg === "GET /api/daten") {
      const schema = url.searchParams.get("schema") ?? "public";
      if (!SCHEMAS.has(schema)) throw new Meldung(400, "Unbekanntes Schema.");
      return json(200, await daten(schema, url.searchParams.get("ohneEigene") === "1"));
    }
    if (weg === "POST /api/feedback") {
      await feedbackAendern(req);
      return json(200, { ok: true });
    }
    throw new Meldung(404, "Nicht gefunden.");
  } catch (e) {
    if (!(e instanceof Meldung)) console.error(e);
    json(e.status ?? 502, { fehler: e instanceof Meldung ? e.message : "Supabase ist nicht erreichbar." });
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Dashboard: http://localhost:${PORT}`));
