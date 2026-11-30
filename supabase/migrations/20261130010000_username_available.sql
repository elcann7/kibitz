-- Sign-up asks for the username in the same form as the email, so the form checks that the
-- name is free before creating the account. Usernames are public (friends add each other by
-- them), so saying whether one is taken reveals nothing private.
create function public.username_available(p_username text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_username ~ '^[A-Za-z0-9_]{3,20}$'
     and not exists (select 1 from profiles where username = p_username::citext);
$$;

grant execute on function public.username_available(text) to anon, authenticated;
