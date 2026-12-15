-- Ejecutar una vez en un proyecto Supabase dedicado. Sin propietario, el acceso queda cerrado.
begin;
create schema if not exists ledger_private;
revoke all on schema ledger_private from public, anon, authenticated;
grant usage on schema ledger_private to authenticated;

create table ledger_private.owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users(id) on delete restrict
);
revoke all on table ledger_private.owner from public, anon, authenticated;
alter table ledger_private.owner enable row level security;

create function ledger_private.is_owner() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from ledger_private.owner where user_id = auth.uid())
$$;
revoke all on function ledger_private.is_owner() from public, anon, authenticated;
grant execute on function ledger_private.is_owner() to authenticated;

create function ledger_private.valid_history(items jsonb) returns boolean
language plpgsql stable security invoker set search_path = ''
as $$
declare rec jsonb;
begin
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) < 1 then return false; end if;
  for rec in select * from jsonb_array_elements(items) loop
    if jsonb_typeof(rec) <> 'object' or not (rec ?& array['value','date','cost'])
       or jsonb_typeof(rec->'date') <> 'string'
       or rec->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or (rec->>'date')::date > (now() at time zone 'Europe/Madrid')::date
       or jsonb_typeof(rec->'value') <> 'number' or (rec->>'value') !~ '^[0-9]{1,12}$'
       or jsonb_typeof(rec->'cost') <> 'number' or (rec->>'cost') !~ '^[0-9]{1,12}$'
    then return false; end if;
  end loop;
  return (select count(distinct (v->>'date')) = jsonb_array_length(items) from jsonb_array_elements(items) v);
exception when invalid_datetime_format or datetime_field_overflow then return false;
end $$;
revoke all on function ledger_private.valid_history(jsonb) from public, anon, authenticated;
grant execute on function ledger_private.valid_history(jsonb) to authenticated;

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 90),
  type text not null check (length(type) between 1 and 48),
  opening bigint not null check (opening between -999999999999 and 999999999999),
  opened date not null check (opened <= (now() at time zone 'Europe/Madrid')::date),
  unique(owner_id,id)
);
create unique index accounts_by_name on public.accounts(owner_id,lower(name));

create table public.movements (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 90),
  kind text not null check(kind in ('income','expense','transfer')),
  amount bigint not null check(amount between 1 and 999999999999),
  date date not null check(date <= (now() at time zone 'Europe/Madrid')::date),
  category text not null check(length(btrim(category)) between 1 and 48),
  capital boolean not null default false check(not capital or kind <> 'transfer'),
  account uuid not null,
  destination uuid,
  check((kind='transfer') = (destination is not null)),
  check(account <> destination),
  foreign key(owner_id,account) references public.accounts(owner_id,id) on delete restrict,
  foreign key(owner_id,destination) references public.accounts(owner_id,id) on delete restrict
);
create index movements_month on public.movements(owner_id,date desc);
create index movements_origin on public.movements(owner_id,account);
create index movements_target on public.movements(owner_id,destination);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  name text not null check(length(btrim(name)) between 1 and 90),
  amount bigint not null check(amount between 1 and 999999999999),
  "interval" smallint not null check("interval" in (1,3,6,12)),
  start date not null check (isfinite(start)),
  automatic boolean not null default false,
  account uuid not null,
  foreign key(owner_id,account) references public.accounts(owner_id,id) on delete restrict
);
create index subscriptions_account on public.subscriptions(owner_id, account);

create table public.positions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  name text not null check(length(btrim(name)) between 1 and 90),
  kind text not null check(kind in ('asset','liability','investment')),
  type text not null check(length(type) between 1 and 48),
  ticker text not null default '' check(length(ticker)<=24),
  risk text not null default '' check(risk in ('','Sin evaluar','Bajo','Medio','Alto')),
  history jsonb not null check(ledger_private.valid_history(history))
);
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  name text not null check(length(btrim(name)) between 1 and 90),
  target bigint not null check(target between 1 and 999999999999),
  saved bigint not null check(saved between 0 and 999999999999),
  due date not null check (isfinite(due))
);
create table public.sources (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  name text not null check(length(btrim(name)) between 1 and 90),
  kind text not null check(kind in ('market','opinion')),
  url text not null check(length(url)<=1000 and url ~ '^https://[^[:space:]@/]+(/|$)'),
  ticker text not null default '' check(length(ticker)<=24)
);

-- Las dos direcciones de la relación respetan la fecha de apertura.
create function ledger_private.ensure_open() returns trigger
language plpgsql security invoker set search_path = ''
as $$
declare earliest date;
begin
  if tg_table_name = 'accounts' then
    if new.opened > old.opened and (
      exists(select 1 from public.movements m where (m.account = new.id or m.destination = new.id) and m.date < new.opened)
      or exists(select 1 from public.subscriptions s where s.account = new.id and s.start < new.opened)
    ) then raise exception 'account has earlier activity' using errcode='23514'; end if;
  elsif tg_table_name = 'movements' then
    perform 1 from public.accounts where id in (new.account,new.destination) order by id for share;
    select max(opened) into earliest from public.accounts where id in (new.account,new.destination);
    if new.date < earliest then raise exception 'movement before opening' using errcode='23514'; end if;
  else
    select opened into earliest from public.accounts where id=new.account for share;
    if new.start < earliest then raise exception 'subscription before opening' using errcode='23514'; end if;
  end if;
  return new;
end $$;
revoke all on function ledger_private.ensure_open() from public, anon, authenticated;
create trigger check_activity before update of opened on public.accounts for each row execute function ledger_private.ensure_open();
create trigger check_open before insert or update on public.movements for each row execute function ledger_private.ensure_open();
create trigger check_open before insert or update on public.subscriptions for each row execute function ledger_private.ensure_open();

create function ledger_private.bump_version() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op='UPDATE' then
    if new.owner_id <> old.owner_id or new.id <> old.id then raise exception 'immutable identity'; end if;
    new.version := old.version + 1;
    new.created_at := old.created_at;
  else
    new.version := 1;
    new.created_at := now();
  end if;
  return new;
end $$;
revoke all on function ledger_private.bump_version() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['accounts','movements','positions','subscriptions','goals','sources'] loop
    execute format('alter table public.%I add column version integer not null default 1, add column created_at timestamptz not null default now()',t);
    execute format('create trigger row_version before insert or update on public.%I for each row execute function ledger_private.bump_version()',t);
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
    execute format('create policy only_owner on public.%I for all to authenticated
      using (owner_id = (select auth.uid()) and (select ledger_private.is_owner()))
      with check (owner_id = (select auth.uid()) and (select ledger_private.is_owner()))',t);
  end loop;
end $$;

-- Una sola instantánea consistente. La identidad y los permisos son los del usuario.
create function public.read_ledger() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select case when ledger_private.is_owner() then jsonb_build_object(
    'accounts',coalesce((select jsonb_agg(to_jsonb(a)-'owner_id'-'created_at' order by a.created_at) from public.accounts a),'[]'::jsonb),
    'movements',coalesce((select jsonb_agg(to_jsonb(m)-'owner_id'-'created_at' order by m.date desc,m.created_at desc) from public.movements m),'[]'::jsonb),
    'subscriptions',coalesce((select jsonb_agg(to_jsonb(s)-'owner_id'-'created_at' order by s.start) from public.subscriptions s),'[]'::jsonb),
    'positions',coalesce((select jsonb_agg(to_jsonb(p)-'owner_id'-'created_at' order by p.created_at desc) from public.positions p),'[]'::jsonb),
    'goals',coalesce((select jsonb_agg(to_jsonb(g)-'owner_id'-'created_at' order by g.due) from public.goals g),'[]'::jsonb),
    'sources',coalesce((select jsonb_agg(to_jsonb(s)-'owner_id'-'created_at' order by s.name) from public.sources s),'[]'::jsonb)
  ) else null end
$$;
revoke all on function public.read_ledger() from public, anon, authenticated;
grant execute on function public.read_ledger() to authenticated;
commit;
