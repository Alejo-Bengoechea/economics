begin;

create table public.category_groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  name text not null check(length(btrim(name)) between 1 and 48),
  kind text not null check(kind in ('income','expense')),
  archived boolean not null default false,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  unique(owner_id,id)
);
create unique index category_groups_active_name
  on public.category_groups(owner_id,kind,lower(name)) where not archived;

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  group_id uuid not null,
  pocket_id uuid,
  name text not null check(length(btrim(name)) between 1 and 48),
  deduction boolean not null default false,
  archived boolean not null default false,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  unique(owner_id,id),
  foreign key(owner_id,group_id) references public.category_groups(owner_id,id),
  foreign key(owner_id,pocket_id) references public.accounts(owner_id,id) on delete set null (pocket_id)
);
create unique index categories_active_name
  on public.categories(owner_id,group_id,lower(name)) where not archived;

do $$
declare t text;
begin
  foreach t in array array['category_groups','categories'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select,insert,update on public.%I to authenticated',t);
    execute format('create policy only_owner on public.%I for all to authenticated
      using (owner_id = (select auth.uid()) and (select ledger_private.is_owner()))
      with check (owner_id = (select auth.uid()) and (select ledger_private.is_owner()))',t);
    execute format('create trigger row_version before insert or update on public.%I
      for each row execute function ledger_private.bump_version()',t);
  end loop;
end $$;

alter table public.movements add column category_id uuid;
alter table public.movements add foreign key(owner_id,category_id)
  references public.categories(owner_id,id);
create index movements_category on public.movements(owner_id,category_id);

create function ledger_private.set_movement_pocket() returns trigger
language plpgsql security invoker set search_path = ''
as $$
declare configured public.categories;
declare group_kind text;
begin
  if tg_op = 'UPDATE' then
    if new.kind = old.kind and new.category_id is not distinct from old.category_id then
      if new.kind = 'expense' then new.account := old.account; end if;
      return new;
    end if;
  end if;
  if new.kind = 'transfer' and new.category_id is not null then
    raise exception 'transfer cannot use an income or expense category' using errcode='23514';
  end if;
  if new.category_id is null then
    if new.kind = 'expense' then
      raise exception 'expense requires a category' using errcode='23514';
    end if;
    return new;
  end if;

  select c.* into configured from public.categories c
    where c.owner_id=new.owner_id and c.id=new.category_id and not c.archived for share;
  select g.kind into group_kind from public.category_groups g
    where g.owner_id=new.owner_id and g.id=configured.group_id and not g.archived for share;
  if group_kind is distinct from new.kind then
    raise exception 'inactive or invalid category' using errcode='23514';
  end if;
  new.category := configured.name;
  if new.kind='expense' and configured.pocket_id is null then
    raise exception 'category requires a pocket' using errcode='23514';
  end if;
  new.account := coalesce(configured.pocket_id,new.account);
  return new;
end $$;
revoke all on function ledger_private.set_movement_pocket() from public, anon, authenticated;
-- PostgreSQL ejecuta los triggers del mismo evento por orden alfabético.
create trigger assign_pocket before insert or update on public.movements
  for each row execute function ledger_private.set_movement_pocket();

create or replace function ledger_private.valid_budget(limits jsonb) returns boolean
language sql immutable security invoker set search_path = ''
as $$
  select case when jsonb_typeof(limits) <> 'object' then false
    else not exists (
      select 1 from jsonb_each(limits) as item(category, amount)
      where length(btrim(category)) not between 1 and 48
      or jsonb_typeof(amount) <> 'number'
      or amount::text !~ '^[0-9]{1,12}$'
    )
  end
$$;

create or replace function public.read_ledger() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select case when ledger_private.is_owner() then jsonb_build_object(
    'accounts',coalesce((select jsonb_agg(to_jsonb(a)-'owner_id'-'created_at' order by a.created_at) from public.accounts a),'[]'::jsonb),
    'movements',coalesce((select jsonb_agg((to_jsonb(m)-'owner_id'-'created_at') || jsonb_build_object('category', coalesce(c.name,m.category)) order by m.date desc,m.created_at desc) from public.movements m left join public.categories c on c.id=m.category_id),'[]'::jsonb),
    'subscriptions',coalesce((select jsonb_agg(to_jsonb(s)-'owner_id'-'created_at' order by s.start) from public.subscriptions s),'[]'::jsonb),
    'positions',coalesce((select jsonb_agg(to_jsonb(p)-'owner_id'-'created_at' order by p.created_at desc) from public.positions p),'[]'::jsonb),
    'goals',coalesce((select jsonb_agg(to_jsonb(g)-'owner_id'-'created_at' order by g.due) from public.goals g),'[]'::jsonb),
    'sources',coalesce((select jsonb_agg(to_jsonb(s)-'owner_id'-'created_at' order by s.name) from public.sources s),'[]'::jsonb),
    'budgets',coalesce((select jsonb_agg(to_jsonb(b)-'owner_id'-'created_at' order by b.month desc) from public.budgets b),'[]'::jsonb),
    'category_groups',coalesce((select jsonb_agg(to_jsonb(g)-'owner_id'-'created_at' order by g.name) from public.category_groups g),'[]'::jsonb),
    'categories',coalesce((select jsonb_agg(to_jsonb(c)-'owner_id'-'created_at' order by c.name) from public.categories c),'[]'::jsonb)
  ) else null end
$$;
revoke all on function public.read_ledger() from public, anon, authenticated;
grant execute on function public.read_ledger() to authenticated;

commit;
