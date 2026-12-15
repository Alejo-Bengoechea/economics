begin;

create function ledger_private.valid_budget(limits jsonb) returns boolean
language sql immutable security invoker set search_path = ''
as $$
  select case when jsonb_typeof(limits) <> 'object' then false
    else not exists (
      select 1 from jsonb_each(limits) as item(category, amount)
      where category not in (
        'Ahorros','Alquiler y trámites','Cuidado personal','Deuda','Otros (ropa, compras, etc.)',
        'Psicóloga','Salidas','Servicios','Supermercado','Suscripciones','Transporte','Viajes'
      )
      or jsonb_typeof(amount) <> 'number'
      or amount::text !~ '^[0-9]{1,12}$'
    )
  end
$$;
revoke all on function ledger_private.valid_budget(jsonb) from public, anon, authenticated;
grant execute on function ledger_private.valid_budget(jsonb) to authenticated;

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  month date not null check (month >= '1900-01-01' and month < '10000-01-01' and extract(day from month) = 1),
  limits jsonb not null default '{}' check (ledger_private.valid_budget(limits)),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  unique(owner_id, month)
);

alter table public.budgets enable row level security;
revoke all on public.budgets from public, anon, authenticated;
grant select,insert,update,delete on public.budgets to authenticated;
create policy only_owner on public.budgets for all to authenticated
  using (owner_id = (select auth.uid()) and (select ledger_private.is_owner()))
  with check (owner_id = (select auth.uid()) and (select ledger_private.is_owner()));
create trigger row_version before insert or update on public.budgets
  for each row execute function ledger_private.bump_version();

create or replace function public.read_ledger() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select case when ledger_private.is_owner() then jsonb_build_object(
    'accounts',coalesce((select jsonb_agg(to_jsonb(a)-'owner_id'-'created_at' order by a.created_at) from public.accounts a),'[]'::jsonb),
    'movements',coalesce((select jsonb_agg(to_jsonb(m)-'owner_id'-'created_at' order by m.date desc,m.created_at desc) from public.movements m),'[]'::jsonb),
    'subscriptions',coalesce((select jsonb_agg(to_jsonb(s)-'owner_id'-'created_at' order by s.start) from public.subscriptions s),'[]'::jsonb),
    'positions',coalesce((select jsonb_agg(to_jsonb(p)-'owner_id'-'created_at' order by p.created_at desc) from public.positions p),'[]'::jsonb),
    'goals',coalesce((select jsonb_agg(to_jsonb(g)-'owner_id'-'created_at' order by g.due) from public.goals g),'[]'::jsonb),
    'sources',coalesce((select jsonb_agg(to_jsonb(s)-'owner_id'-'created_at' order by s.name) from public.sources s),'[]'::jsonb),
    'budgets',coalesce((select jsonb_agg(to_jsonb(b)-'owner_id'-'created_at' order by b.month desc) from public.budgets b),'[]'::jsonb)
  ) else null end
$$;
revoke all on function public.read_ledger() from public, anon, authenticated;
grant execute on function public.read_ledger() to authenticated;
commit;
