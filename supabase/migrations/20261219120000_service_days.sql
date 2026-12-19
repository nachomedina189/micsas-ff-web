-- Dies de pase configurables des de cocina.html.
--
-- Per defecte hi ha servei divendres i diumenge. Cuina pot obrir un dia
-- que normalment no hi ha servei (p. ex. un dissabte especial Barça) o
-- tancar-ne un que sí que n'hi hauria (vacances, mal temps...). Cada
-- excepció és per a una data concreta: l'endemà tot torna a la normalitat.
--
--   · service_day_overrides: una fila per data amb excepció (open true/false).
--   · is_service_day(data): la regla única (excepció o, si no n'hi ha,
--     divendres/diumenge). La fa servir place-order per rebutjar comandes.
--   · get_service_overrides(des_de): les excepcions a partir d'una data,
--     perquè les pàgines (pedido, pre-pedido, carta, menu, cuina) sàpiguen
--     quins dies es poden triar. Pública: no exposa res de cap client.
--   · set_service_day(data, mode): cuina obre, tanca o torna a la normalitat.

create table if not exists public.service_day_overrides (
  day        date primary key,
  open       boolean not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

alter table public.service_day_overrides enable row level security;
drop policy if exists "public_select_service_day_overrides" on public.service_day_overrides;
create policy "public_select_service_day_overrides" on public.service_day_overrides
  for select using (true);
-- Sense polítiques d'escriptura: només es canvia via set_service_day.

-- Dies de servei per defecte (0 = diumenge ... 6 = dissabte). Ha de
-- coincidir amb DEFAULT_DAYS de dies-pase.js.
create or replace function public.is_default_service_day(p_date date)
returns boolean
language sql
immutable
as $$
  select extract(dow from p_date)::int in (5, 0);
$$;

create or replace function public.is_service_day(p_date date)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(
    (select o.open from public.service_day_overrides o where o.day = p_date),
    public.is_default_service_day(p_date)
  );
$$;

revoke all on function public.is_service_day(date) from public;
grant execute on function public.is_service_day(date) to anon, authenticated, service_role;

create or replace function public.get_service_overrides(p_from date)
returns table (day date, open boolean)
language sql
security definer
set search_path = public
stable
as $$
  select o.day, o.open
  from public.service_day_overrides o
  where o.day >= coalesce(p_from, current_date - 1)
  order by o.day;
$$;

revoke all on function public.get_service_overrides(date) from public;
grant execute on function public.get_service_overrides(date) to anon, authenticated, service_role;

-- p_mode 'open'    → aquell dia hi ha servei
--        'closed'  → aquell dia no hi ha servei
--        'default' → torna a la regla normal (esborra l'excepció)
-- Si el mode coincideix amb el que ja tocaria per defecte, no es desa cap
-- excepció (així no queden files que no canvien res).
create or replace function public.set_service_day(p_date date, p_mode text)
returns void
language plpgsql
security definer
set search_path = public
volatile
as $$
begin
  if not public.is_staff() then
    raise exception 'NOT_STAFF';
  end if;
  if p_date is null then raise exception 'MISSING_DATE'; end if;
  if p_mode not in ('open', 'closed', 'default') then raise exception 'INVALID_MODE'; end if;

  if p_mode = 'default' or (p_mode = 'open') = public.is_default_service_day(p_date) then
    delete from public.service_day_overrides where day = p_date;
  else
    insert into public.service_day_overrides (day, open, updated_at, updated_by)
    values (p_date, p_mode = 'open', now(), auth.uid())
    on conflict (day) do update
      set open = excluded.open, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  end if;
end;
$$;

revoke all on function public.set_service_day(date, text) from public, anon;
grant execute on function public.set_service_day(date, text) to authenticated;

-- Especial Barça: dissabte 19/12/2026 hi ha pase.
insert into public.service_day_overrides (day, open) values ('2026-12-19', true)
on conflict (day) do update set open = true, updated_at = now();
