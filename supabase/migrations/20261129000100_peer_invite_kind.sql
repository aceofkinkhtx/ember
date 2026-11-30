-- The join page shows whether an invite is for a Peer. A separate function, so
-- get_invite keeps its shape for older copies of Ember.
create or replace function public.get_invite_kind(invite_code text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select i.connection_kind from public.invites i where i.code = upper(invite_code);
$$;
revoke all on function public.get_invite_kind(text) from public;
grant execute on function public.get_invite_kind(text) to anon, authenticated;
