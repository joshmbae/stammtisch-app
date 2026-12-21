-- Feedback aus der App: Fehler, Idee oder Sonstiges, ein Textfeld, fertig.
--
-- Datensparsam: Gespeichert werden Art, Text, App-Version und Plattform. Wer
-- es geschrieben hat (Profil und Stammtisch), kommt nur dazu, wenn man es in
-- der App ausdrücklich einschaltet – für Rückfragen. Eine E-Mail-Adresse nur,
-- wenn man sie für eine Antwort selbst einträgt. Wird das Profil oder der
-- Stammtisch gelöscht, verschwindet auch der Verweis.
--
-- Sicherheit: Die Tabelle hat RLS ohne Policy, ist aus der App also weder
-- lesbar noch beschreibbar. Einziger Weg hinein ist rpc_feedback_senden, das
-- Länge und Zugehörigkeit prüft und auf 10 Einsendungen pro Gerät in 15
-- Minuten begrenzt (fehlversuche_pruefen aus 2026-10-31; die Zähler-Einträge
-- werden nach einem Tag gelöscht).
--
-- Auslesen: siehe supabase/feedback.md.
--
-- Prod-Übernahme: „dev.“ durch „public.“ ersetzen, vor der App-Version
-- ausführen, die das Feedback anbietet.

create table if not exists dev.feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  art text not null check (art in ('fehler', 'idee', 'sonstiges')),
  text text not null check (length(text) between 1 and 2000),
  app_version text,
  plattform text,
  -- Nur mit Zustimmung gesetzt.
  stammtisch_id uuid references dev.stammtische (id) on delete set null,
  member_id text references dev.members (id) on delete set null,
  -- Freiwillig, nur für eine Antwort.
  email text check (length(email) <= 254),
  -- Bearbeitung: neu → eingeplant → erledigt (oder verworfen).
  status text not null default 'neu' check (status in ('neu', 'eingeplant', 'erledigt', 'verworfen'))
);
create index if not exists feedback_status_idx on dev.feedback (status, created_at);
create index if not exists feedback_member_idx on dev.feedback (member_id);
create index if not exists feedback_stammtisch_idx on dev.feedback (stammtisch_id);

alter table dev.feedback enable row level security;
revoke all on dev.feedback from anon, authenticated;

create or replace function dev.rpc_feedback_senden(
  p_art text,
  p_text text,
  p_app_version text default null,
  p_plattform text default null,
  p_member_id text default null,
  p_email text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_text text := trim(coalesce(p_text, ''));
  v_email text := nullif(trim(coalesce(p_email, '')), '');
  v_stammtisch_id uuid;
begin
  if auth.uid() is null then
    raise exception 'nicht angemeldet';
  end if;
  if length(v_text) = 0 or length(v_text) > 2000 then
    raise exception 'ungültiger Text';
  end if;
  if v_email is not null and (length(v_email) > 254 or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$') then
    raise exception 'ungültige E-Mail-Adresse';
  end if;
  perform dev.fehlversuche_pruefen('feedback', 'feedback', 10, 1000000);
  if p_member_id is not null then
    select stammtisch_id into v_stammtisch_id from dev.members where id = p_member_id;
    if v_stammtisch_id is null or not dev.hat_zugang(v_stammtisch_id) then
      raise exception 'kein Zugriff auf dieses Mitglied';
    end if;
  end if;
  insert into dev.feedback (art, text, app_version, plattform, stammtisch_id, member_id, email)
  values (p_art, v_text, left(p_app_version, 20), left(p_plattform, 40), v_stammtisch_id, p_member_id, v_email);
  insert into dev.fehlversuche (art, ziel, auth_user_id) values ('feedback', 'feedback', auth.uid());
end;
$$;
revoke all on function dev.rpc_feedback_senden(text, text, text, text, text, text) from public, anon;
grant execute on function dev.rpc_feedback_senden(text, text, text, text, text, text) to authenticated;
