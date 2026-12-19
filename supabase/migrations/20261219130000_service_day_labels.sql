-- Text especial per als dies de pase (p. ex. "Especial Barça"): cuina
-- l'escriu a cocina.html i la web el posa al botó "Demana" d'aquell dia.
--
--   · service_day_overrides.label: el text (null = cap).
--   · get_service_overrides torna també el text.
--   · set_service_day(data, mode, text): ara accepta el text. Es crida
--     sempre amb el text actual, així obrir/tancar no l'esborra. Si el dia
--     queda com per defecte i sense text, la fila s'esborra.

alter table public.service_day_overrides add column if not exists label text;
alter table public.service_day_overrides drop constraint if exists service_day_overrides_label_len;
alter table public.service_day_overrides add constraint service_day_overrides_label_len
  check (label is null or char_length(label) <= 40);

drop function if exists public.get_service_overrides(date);
create function public.get_service_overrides(p_from date)
returns table (day date, open boolean, label text)
language sql
security definer
set search_path = public
stable
as $$
  select o.day, o.open, o.label
  from public.service_day_overrides o
  where o.day >= coalesce(p_from, current_date - 1)
  order by o.day;
$$;

revoke all on function public.get_service_overrides(date) from public;
grant execute on function public.get_service_overrides(date) to anon, authenticated, service_role;

-- Una sola versió (amb el text opcional): si en quedessin dues, una crida
-- amb 2 arguments seria ambigua.
drop function if exists public.set_service_day(date, text);
create or replace function public.set_service_day(p_date date, p_mode text, p_label text default null)
returns void
language plpgsql
security definer
set search_path = public
volatile
as $$
declare
  v_open  boolean;
  v_label text := nullif(btrim(coalesce(p_label, '')), '');
begin
  if not public.is_staff() then
    raise exception 'NOT_STAFF';
  end if;
  if p_date is null then raise exception 'MISSING_DATE'; end if;
  if p_mode not in ('open', 'closed', 'default') then raise exception 'INVALID_MODE'; end if;
  if v_label is not null and char_length(v_label) > 40 then raise exception 'LABEL_TOO_LONG'; end if;

  v_open := case p_mode when 'open' then true when 'closed' then false else public.is_default_service_day(p_date) end;
  -- Un dia tancat no porta text.
  if not v_open then v_label := null; end if;

  if v_open = public.is_default_service_day(p_date) and v_label is null then
    delete from public.service_day_overrides where day = p_date;
  else
    insert into public.service_day_overrides (day, open, label, updated_at, updated_by)
    values (p_date, v_open, v_label, now(), auth.uid())
    on conflict (day) do update
      set open = excluded.open, label = excluded.label,
          updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  end if;
end;
$$;

revoke all on function public.set_service_day(date, text, text) from public, anon;
grant execute on function public.set_service_day(date, text, text) to authenticated;

-- Avui: Especial Barça.
update public.service_day_overrides set label = 'Especial Barça' where day = '2026-12-19';
