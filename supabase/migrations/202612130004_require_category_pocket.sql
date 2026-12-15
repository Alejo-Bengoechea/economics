begin;
create function ledger_private.require_category_pocket() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if new.pocket_id is null then
    raise exception 'category requires a pocket' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function ledger_private.require_category_pocket() from public, anon, authenticated;
create trigger require_category_pocket before insert on public.categories
  for each row execute function ledger_private.require_category_pocket();
commit;
