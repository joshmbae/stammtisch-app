-- Feedback aus der App: Prod-Migration (Schema public).
-- Erzeugt aus supabase/migrations/2026-12-21-feedback.sql (dev durch public ersetzt).
-- Ausgeführt am 21.12.2026, vor dem Release der App-Version mit Feedback. Nur ergänzend
-- (neue Tabelle, neue Funktion) – ältere App-Versionen laufen weiter.

begin;

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  art text not null check (art in ('fehler', 'idee', 'sonstiges')),
  text text not null check (length(text) between 1 and 2000),
  app_version text,
  plattform text,
  -- Nur mit Zustimmung gesetzt.
  stammtisch_id uuid references public.stammtische (id) on delete set null,
  member_id text references public.members (id) on delete set null,
  -- Freiwillig, nur für eine Antwort.
  email text check (length(email) <= 254),
  -- Bearbeitung: neu → eingeplant → erledigt (oder verworfen).
  status text not null default 'neu' check (status in ('neu', 'eingeplant', 'erledigt', 'verworfen'))
);
create index if not exists feedback_status_idx on public.feedback (status, created_at);
create index if not exists feedback_member_idx on public.feedback (member_id);
create index if not exists feedback_stammtisch_idx on public.feedback (stammtisch_id);

alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;

create or replace function public.rpc_feedback_senden(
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
  perform public.fehlversuche_pruefen('feedback', 'feedback', 10, 1000000);
  if p_member_id is not null then
    select stammtisch_id into v_stammtisch_id from public.members where id = p_member_id;
    if v_stammtisch_id is null or not public.hat_zugang(v_stammtisch_id) then
      raise exception 'kein Zugriff auf dieses Mitglied';
    end if;
  end if;
  insert into public.feedback (art, text, app_version, plattform, stammtisch_id, member_id, email)
  values (p_art, v_text, left(p_app_version, 20), left(p_plattform, 40), v_stammtisch_id, p_member_id, v_email);
  insert into public.fehlversuche (art, ziel, auth_user_id) values ('feedback', 'feedback', auth.uid());
end;
$$;
revoke all on function public.rpc_feedback_senden(text, text, text, text, text, text) from public, anon;
grant execute on function public.rpc_feedback_senden(text, text, text, text, text, text) to authenticated;

commit;
