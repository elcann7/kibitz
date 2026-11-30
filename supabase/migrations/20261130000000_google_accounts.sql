-- Google sign-in and a chess.com username that follows the account to any device.

-- A Google sign-up has no username yet: the profile is created later by claim_username().
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  wanted text := new.raw_user_meta_data ->> 'username';
begin
  if wanted is not null and wanted ~ '^[A-Za-z0-9_]{3,20}$' then
    insert into public.profiles (id, username) values (new.id, wanted);
  end if;
  return new;
end $$;

create function public.claim_username(p_username text) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  row public.profiles;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_username is null or p_username !~ '^[A-Za-z0-9_]{3,20}$' then raise exception 'bad_username'; end if;
  if exists (select 1 from profiles where id = me) then raise exception 'already_has_username'; end if;
  begin
    insert into profiles (id, username) values (me, p_username) returning * into row;
  exception when unique_violation then
    raise exception 'username_taken';
  end;
  return row;
end $$;

revoke execute on function public.claim_username(text) from public, anon;
grant execute on function public.claim_username(text) to authenticated;

-- Private per-account settings: only the owner can read them (friends see the profile only).
create table public.account_settings (
  id uuid primary key references public.profiles (id) on delete cascade,
  chesscom_username text check (chesscom_username is null or char_length(chesscom_username) between 1 and 40),
  updated_at timestamptz not null default now()
);

alter table public.account_settings enable row level security;
create policy "own settings" on public.account_settings for select to authenticated using (id = auth.uid());
revoke insert, update, delete on public.account_settings from anon, authenticated;

create function public.set_chesscom_username(p_username text) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  clean text := nullif(btrim(p_username), '');
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not exists (select 1 from profiles where id = me) then raise exception 'no_profile'; end if;
  if clean is not null and char_length(clean) > 40 then raise exception 'bad_username'; end if;
  insert into account_settings (id, chesscom_username, updated_at) values (me, clean, now())
  on conflict (id) do update set chesscom_username = excluded.chesscom_username, updated_at = now();
end $$;

revoke execute on function public.set_chesscom_username(text) from public, anon;
grant execute on function public.set_chesscom_username(text) to authenticated;
