-- Kibitz online play: usernames, friends, challenges and games between friends.
-- The database only relays moves and keeps the clocks honest. Stockfish never runs here:
-- every player's own browser analyses the game. Clients cannot write tables directly;
-- every write goes through a SECURITY DEFINER function that checks the caller.

create extension if not exists citext;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username citext not null unique check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  created_at timestamptz not null default now()
);

-- A profile is created together with the auth user; the username comes from sign-up metadata.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username) values (new.id, new.raw_user_meta_data ->> 'username');
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------- friendships
create table public.friendships (
  id bigint generated always as identity primary key,
  requester uuid not null constraint friendships_requester_fkey references public.profiles (id) on delete cascade,
  addressee uuid not null constraint friendships_addressee_fkey references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  check (requester <> addressee)
);
create unique index friendships_pair on public.friendships (least(requester, addressee), greatest(requester, addressee));

create function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from friendships
    where status = 'accepted'
      and ((requester = a and addressee = b) or (requester = b and addressee = a))
  );
$$;

-- -------------------------------------------------------------- challenges
create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null constraint challenges_from_fkey references public.profiles (id) on delete cascade,
  to_user uuid not null constraint challenges_to_fkey references public.profiles (id) on delete cascade,
  start_fen text not null check (length(start_fen) between 20 and 100),
  custom boolean not null default false,
  initial_sec int not null check (initial_sec between 0 and 10800), -- 0 = no clock
  increment_sec int not null default 0 check (increment_sec between 0 and 180),
  from_color text not null check (from_color in ('white', 'black', 'random')),
  live_labels boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  game_id uuid,
  created_at timestamptz not null default now()
);
create index challenges_to_pending on public.challenges (to_user) where status = 'pending';

-- ------------------------------------------------------------------- games
create table public.games (
  id uuid primary key default gen_random_uuid(),
  white uuid not null constraint games_white_fkey references public.profiles (id) on delete cascade,
  black uuid not null constraint games_black_fkey references public.profiles (id) on delete cascade,
  start_fen text not null,
  custom boolean not null default false,
  initial_sec int not null,
  increment_sec int not null,
  live_labels boolean not null,
  moves text[] not null default '{}',
  turn text not null check (turn in ('w', 'b')),
  -- Remaining time of each side at last_move_at; null when the game has no clock.
  white_ms bigint,
  black_ms bigint,
  last_move_at timestamptz not null default now(),
  draw_offer uuid,
  status text not null default 'active' check (status in ('active', 'finished', 'aborted')),
  result text check (result in ('1-0', '0-1', '1/2-1/2')),
  termination text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index games_white on public.games (white);
create index games_black on public.games (black);

-- --------------------------------------------------------------------- RLS
alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.challenges enable row level security;
alter table public.games enable row level security;

create policy "profiles are visible to signed-in users" on public.profiles
  for select to authenticated using (true);
create policy "own friendships" on public.friendships
  for select to authenticated using (auth.uid() in (requester, addressee));
create policy "own challenges" on public.challenges
  for select to authenticated using (auth.uid() in (from_user, to_user));
create policy "own games" on public.games
  for select to authenticated using (auth.uid() in (white, black));

revoke insert, update, delete on public.profiles, public.friendships, public.challenges, public.games
  from anon, authenticated;

-- ------------------------------------------------------------------ friends
create function public.send_friend_request(p_username text) returns public.friendships
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  target uuid;
  f friendships;
begin
  if me is null then raise exception 'not signed in'; end if;
  select id into target from profiles where username = p_username::citext;
  if target is null then raise exception 'user not found' using errcode = 'P0002'; end if;
  if target = me then raise exception 'cannot add yourself'; end if;

  select * into f from friendships
   where (requester = me and addressee = target) or (requester = target and addressee = me);
  if found then
    -- They already asked me: sending a request back accepts theirs.
    if f.status = 'pending' and f.requester = target then
      update friendships set status = 'accepted' where id = f.id returning * into f;
    end if;
    return f;
  end if;

  if (select count(*) from friendships where requester = me and status = 'pending') >= 30 then
    raise exception 'too many pending requests';
  end if;
  insert into friendships (requester, addressee) values (me, target) returning * into f;
  return f;
end $$;

create function public.respond_friend_request(p_id bigint, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_accept then
    update friendships set status = 'accepted'
     where id = p_id and addressee = auth.uid() and status = 'pending';
  else
    delete from friendships where id = p_id and addressee = auth.uid() and status = 'pending';
  end if;
end $$;

-- Removes a friend, or withdraws a request I sent.
create function public.remove_friend(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from friendships where id = p_id and auth.uid() in (requester, addressee);
end $$;

-- --------------------------------------------------------------- challenges
create function public.create_challenge(
  p_to text, p_fen text, p_custom boolean, p_initial_sec int, p_increment_sec int,
  p_color text, p_live_labels boolean
) returns public.challenges
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  target uuid;
  c challenges;
begin
  if me is null then raise exception 'not signed in'; end if;
  select id into target from profiles where username = p_to::citext;
  if target is null then raise exception 'user not found' using errcode = 'P0002'; end if;
  if not are_friends(me, target) then raise exception 'you can only challenge friends'; end if;
  if split_part(p_fen, ' ', 2) not in ('w', 'b') then raise exception 'bad position'; end if;
  -- One open challenge per friend: a new one replaces the previous.
  update challenges set status = 'cancelled'
   where from_user = me and to_user = target and status = 'pending';
  insert into challenges (from_user, to_user, start_fen, custom, initial_sec, increment_sec, from_color, live_labels)
  values (me, target, p_fen, p_custom, p_initial_sec, p_increment_sec, p_color, p_live_labels)
  returning * into c;
  return c;
end $$;

create function public.accept_challenge(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  c challenges;
  challenger_white boolean;
  g uuid;
  ms bigint;
begin
  select * into c from challenges where id = p_id for update;
  if not found or c.to_user <> auth.uid() then raise exception 'challenge not found'; end if;
  if c.status <> 'pending' then raise exception 'challenge is no longer open'; end if;
  if c.created_at < now() - interval '15 minutes' then raise exception 'challenge expired'; end if;

  challenger_white := case c.from_color when 'white' then true when 'black' then false else random() < 0.5 end;
  ms := case when c.initial_sec > 0 then c.initial_sec::bigint * 1000 else null end;

  insert into games (white, black, start_fen, custom, initial_sec, increment_sec, live_labels, turn, white_ms, black_ms)
  values (
    case when challenger_white then c.from_user else c.to_user end,
    case when challenger_white then c.to_user else c.from_user end,
    c.start_fen, c.custom, c.initial_sec, c.increment_sec, c.live_labels,
    split_part(c.start_fen, ' ', 2), ms, ms
  ) returning id into g;

  update challenges set status = 'accepted', game_id = g where id = p_id;
  return g;
end $$;

create function public.decline_challenge(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update challenges set status = 'declined' where id = p_id and to_user = auth.uid() and status = 'pending';
end $$;

create function public.cancel_challenge(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update challenges set status = 'cancelled' where id = p_id and from_user = auth.uid() and status = 'pending';
end $$;

-- -------------------------------------------------------------------- games
create function public.server_now() returns timestamptz language sql stable as $$ select now(); $$;

-- Loads an active game the caller plays in, locked for update.
create function public.lock_my_game(p_game uuid) returns public.games
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  select * into g from games where id = p_game for update;
  if not found or auth.uid() not in (g.white, g.black) then raise exception 'game not found'; end if;
  if g.status <> 'active' then raise exception 'game is over'; end if;
  return g;
end $$;
revoke execute on function public.lock_my_game(uuid) from public, anon, authenticated;

-- Plays a move. The server checks the turn, the ply number and the clock; both browsers
-- check that the move is legal. p_end is set by the mover when the move ends the game.
create function public.make_move(p_game uuid, p_ply int, p_uci text, p_end text default null)
returns public.games
language plpgsql security definer set search_path = public as $$
declare
  g games := lock_my_game(p_game);
  me uuid := auth.uid();
  n int := cardinality(g.moves);
  left_ms bigint;
begin
  if (g.turn = 'w' and me <> g.white) or (g.turn = 'b' and me <> g.black) then
    raise exception 'not your turn';
  end if;
  if p_ply <> n then raise exception 'out of sync'; end if;
  if p_uci !~ '^[a-h][1-8][a-h][1-8][qrbn]?$' then raise exception 'bad move'; end if;
  if p_end is not null and p_end not in ('checkmate', 'stalemate', 'repetition', 'insufficient', 'fiftyMove') then
    raise exception 'bad ending';
  end if;

  if g.white_ms is not null then
    left_ms := case when g.turn = 'w' then g.white_ms else g.black_ms end;
    -- Each side's first move is free; after that the mover's clock runs.
    if n >= 2 then
      left_ms := left_ms - (extract(epoch from (now() - g.last_move_at)) * 1000)::bigint;
      if left_ms <= 0 then
        update games set status = 'finished', termination = 'timeout', draw_offer = null, updated_at = now(),
               result = case when g.turn = 'w' then '0-1' else '1-0' end,
               white_ms = case when g.turn = 'w' then 0 else white_ms end,
               black_ms = case when g.turn = 'b' then 0 else black_ms end
         where id = p_game returning * into g;
        return g;
      end if;
      left_ms := left_ms + g.increment_sec::bigint * 1000;
    end if;
  end if;

  update games set
    moves = moves || p_uci,
    turn = case when g.turn = 'w' then 'b' else 'w' end,
    white_ms = case when g.turn = 'w' then left_ms else white_ms end,
    black_ms = case when g.turn = 'b' then left_ms else black_ms end,
    last_move_at = now(),
    draw_offer = null,
    updated_at = now(),
    status = case when p_end is null then 'active' else 'finished' end,
    termination = p_end,
    result = case
      when p_end is null then null
      when p_end = 'checkmate' then case when g.turn = 'w' then '1-0' else '0-1' end
      else '1/2-1/2' end
  where id = p_game returning * into g;
  return g;
end $$;

-- Ends the game on time when the side to move has run out (either player may call it).
create function public.claim_timeout(p_game uuid) returns public.games
language plpgsql security definer set search_path = public as $$
declare
  g games := lock_my_game(p_game);
  left_ms bigint;
begin
  if g.white_ms is null or cardinality(g.moves) < 2 then return g; end if;
  left_ms := (case when g.turn = 'w' then g.white_ms else g.black_ms end)
             - (extract(epoch from (now() - g.last_move_at)) * 1000)::bigint;
  if left_ms > 0 then return g; end if;
  update games set status = 'finished', termination = 'timeout', draw_offer = null, updated_at = now(),
         result = case when g.turn = 'w' then '0-1' else '1-0' end,
         white_ms = case when g.turn = 'w' then 0 else white_ms end,
         black_ms = case when g.turn = 'b' then 0 else black_ms end
   where id = p_game returning * into g;
  return g;
end $$;

create function public.resign_game(p_game uuid) returns public.games
language plpgsql security definer set search_path = public as $$
declare g games := lock_my_game(p_game);
begin
  update games set status = 'finished', termination = 'resignation', draw_offer = null, updated_at = now(),
         result = case when auth.uid() = g.white then '0-1' else '1-0' end
   where id = p_game returning * into g;
  return g;
end $$;

-- Abort is only possible before both sides have moved.
create function public.abort_game(p_game uuid) returns public.games
language plpgsql security definer set search_path = public as $$
declare g games := lock_my_game(p_game);
begin
  if cardinality(g.moves) >= 2 then raise exception 'too late to abort'; end if;
  update games set status = 'aborted', termination = 'aborted', updated_at = now()
   where id = p_game returning * into g;
  return g;
end $$;

-- Offering when the opponent has already offered accepts the draw.
create function public.offer_draw(p_game uuid) returns public.games
language plpgsql security definer set search_path = public as $$
declare g games := lock_my_game(p_game);
begin
  if g.draw_offer is not null and g.draw_offer <> auth.uid() then
    update games set status = 'finished', termination = 'agreement', result = '1/2-1/2',
           draw_offer = null, updated_at = now()
     where id = p_game returning * into g;
  else
    update games set draw_offer = auth.uid(), updated_at = now() where id = p_game returning * into g;
  end if;
  return g;
end $$;

create function public.decline_draw(p_game uuid) returns public.games
language plpgsql security definer set search_path = public as $$
declare g games := lock_my_game(p_game);
begin
  if g.draw_offer is not null and g.draw_offer <> auth.uid() then
    update games set draw_offer = null, updated_at = now() where id = p_game returning * into g;
  end if;
  return g;
end $$;

-- --------------------------------------------------------------- privileges
revoke execute on function public.are_friends(uuid, uuid) from public, anon, authenticated;
revoke execute on function
  public.send_friend_request(text), public.respond_friend_request(bigint, boolean), public.remove_friend(bigint),
  public.create_challenge(text, text, boolean, int, int, text, boolean), public.accept_challenge(uuid),
  public.decline_challenge(uuid), public.cancel_challenge(uuid),
  public.make_move(uuid, int, text, text), public.claim_timeout(uuid), public.resign_game(uuid),
  public.abort_game(uuid), public.offer_draw(uuid), public.decline_draw(uuid), public.server_now()
  from public, anon;
grant execute on function
  public.send_friend_request(text), public.respond_friend_request(bigint, boolean), public.remove_friend(bigint),
  public.create_challenge(text, text, boolean, int, int, text, boolean), public.accept_challenge(uuid),
  public.decline_challenge(uuid), public.cancel_challenge(uuid),
  public.make_move(uuid, int, text, text), public.claim_timeout(uuid), public.resign_game(uuid),
  public.abort_game(uuid), public.offer_draw(uuid), public.decline_draw(uuid), public.server_now()
  to authenticated;

-- ---------------------------------------------------------------- realtime
alter publication supabase_realtime add table public.friendships, public.challenges, public.games;
