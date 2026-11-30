-- Peers (Michael, Nov 29): a second kind of connection, for anyone (Top and
-- Top, bottom and bottom, or any mix) who wants to share messages, gear and
-- designs, and nothing else. Peers never see each other's profile (intake),
-- never share a SceneVibe, and never start a scene request. Scene partners are
-- unchanged.

-- Connections ----------------------------------------------------------------

alter table public.connections
  add column kind text not null default 'scene' check (kind in ('scene', 'peer'));

-- Roles have to fit only for scene partners. Peers keep their usual roles.
alter table public.connections drop constraint connections_roles_fit;
alter table public.connections add constraint connections_roles_fit
  check (kind = 'peer' or not (role_a = role_b and role_a <> 'switch'));

-- People can't change the kind themselves: only status and roles are
-- updatable by the app (column grants), so kind is set by the server only.

-- Scene partners: connected, and not as peers.
create or replace function public.is_scene_partner(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.connections c
    where c.status <> 'ended'
      and c.kind = 'scene'
      and ((c.user_a = a and c.user_b = b) or (c.user_a = b and c.user_b = a))
  );
$$;
revoke all on function public.is_scene_partner(uuid, uuid) from public, anon;
grant execute on function public.is_scene_partner(uuid, uuid) to authenticated;

-- Makes or reopens a connection. A peer invite never turns an existing scene
-- connection into a peer one (or back): end it first.
drop function public.connect_people(uuid, text, uuid, text);
create function public.connect_people(a uuid, a_role text, b uuid, b_role text, conn_kind text default 'scene')
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  conn uuid;
  existing public.connections%rowtype;
begin
  if a_role not in ('top', 'bottom', 'switch') or b_role not in ('top', 'bottom', 'switch') then
    raise exception 'Choose Top, bottom or switch.';
  end if;
  if conn_kind not in ('scene', 'peer') then
    raise exception 'That kind of connection was not found';
  end if;
  if conn_kind = 'scene' and a_role = b_role and a_role <> 'switch' then
    raise exception 'Those roles don''t fit together. One of you needs to Top or switch, and the other to bottom or switch.';
  end if;

  select * into existing from public.connections c
  where least(c.user_a, c.user_b) = least(a, b) and greatest(c.user_a, c.user_b) = greatest(a, b);
  if found and existing.status <> 'ended' and existing.kind <> conn_kind then
    raise exception 'You are already connected';
  end if;

  perform set_config('ember.server_change', 'on', true);
  insert into public.connections (user_a, user_b, role_a, role_b, kind)
  values (a, b, a_role, b_role, conn_kind)
  on conflict ((least(user_a, user_b)), (greatest(user_a, user_b))) do update
    set status = 'active',
        kind = excluded.kind,
        role_a = case when public.connections.user_a = excluded.user_a then excluded.role_a else excluded.role_b end,
        role_b = case when public.connections.user_a = excluded.user_a then excluded.role_b else excluded.role_a end
  returning id into conn;
  perform set_config('ember.server_change', '', true);
  return conn;
end;
$$;
revoke all on function public.connect_people(uuid, text, uuid, text, text) from public, anon, authenticated;

-- Invites and personal-code requests carry the kind ---------------------------

alter table public.invites
  add column connection_kind text not null default 'scene' check (connection_kind in ('scene', 'peer'));

alter table public.connection_requests
  add column connection_kind text not null default 'scene' check (connection_kind in ('scene', 'peer'));
grant select (connection_kind) on public.connection_requests to authenticated;

create or replace function public.accept_invite(invite_code text, my_role text default null)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  inv public.invites%rowtype;
  conn uuid;
begin
  if me is null then
    raise exception 'Sign in to accept an invite';
  end if;

  select * into inv from public.invites where code = upper(invite_code) for update;
  if not found or inv.kind <> 'account' then
    raise exception 'This invite was not found';
  end if;
  if inv.used_at is not null then
    raise exception 'This invite has already been used';
  end if;
  if inv.expires_at < now() then
    raise exception 'This invite has expired';
  end if;
  if inv.created_by = me then
    raise exception 'You cannot accept your own invite';
  end if;

  conn := public.connect_people(
    inv.created_by, inv.inviter_role,
    me, coalesce(my_role, case
      when inv.connection_kind = 'peer' then inv.inviter_role
      when inv.inviter_role = 'top' then 'bottom'
      when inv.inviter_role = 'bottom' then 'top'
      else 'switch' end),
    inv.connection_kind
  );
  update public.invites set used_at = now(), used_by = me where id = inv.id;
  return conn;
end;
$$;

-- The old three-argument form keeps working for older copies of Ember (scene only).
create or replace function public.send_request(personal_code text, my_role text, card text, as_peer boolean default false)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  target public.personal_codes%rowtype;
begin
  if me is null then
    raise exception 'Sign in to send a request';
  end if;
  select * into target from public.personal_codes where code = upper(btrim(personal_code)) and active;
  if not found then
    raise exception 'That code was not found';
  end if;
  if target.user_id = me then
    raise exception 'That is your own code';
  end if;
  if my_role not in ('top', 'bottom', 'switch') then
    raise exception 'Choose Top, bottom or switch.';
  end if;
  if card is null or char_length(card) = 0 or char_length(card) > 8000 then
    raise exception 'That request could not be sent';
  end if;
  if public.is_connected(me, target.user_id) then
    raise exception 'You are already connected';
  end if;
  if exists (select 1 from public.connection_requests r where r.from_id = me and r.to_id = target.user_id and r.status = 'pending') then
    raise exception 'Your request is already waiting';
  end if;
  if (select count(*) from public.connection_requests r where r.from_id = me and r.created_at > now() - interval '1 day') >= 10 then
    raise exception 'You have sent a lot of requests today. Try again tomorrow.';
  end if;

  insert into public.connection_requests (from_id, to_id, from_role, sealed_card, silenced, connection_kind)
  values (
    me, target.user_id, my_role, card,
    exists (select 1 from public.blocks b where b.blocker_id = target.user_id and b.blocked_id = me),
    case when as_peer then 'peer' else 'scene' end
  );
end;
$$;
drop function if exists public.send_request(text, text, text);
revoke all on function public.send_request(text, text, text, boolean) from public, anon;
grant execute on function public.send_request(text, text, text, boolean) to authenticated;

create or replace function public.respond_request(request_id uuid, accept boolean, my_role text default null, block boolean default false)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  req public.connection_requests%rowtype;
  conn uuid;
begin
  select * into req from public.connection_requests
  where id = request_id and to_id = me and status = 'pending' and not silenced
  for update;
  if not found then
    raise exception 'This request is no longer waiting';
  end if;

  if accept then
    conn := public.connect_people(
      req.from_id, req.from_role,
      me, coalesce(my_role, case
        when req.connection_kind = 'peer' then req.from_role
        when req.from_role = 'top' then 'bottom'
        when req.from_role = 'bottom' then 'top'
        else 'switch' end),
      req.connection_kind
    );
    update public.connection_requests set status = 'accepted', decided_at = now() where id = req.id;
    return conn;
  end if;

  update public.connection_requests set status = 'declined', decided_at = now() where id = req.id;
  if block then
    insert into public.blocks (blocker_id, blocked_id) values (me, req.from_id) on conflict do nothing;
  end if;
  return null;
end;
$$;

-- What peers can't do -----------------------------------------------------------

-- Profiles (intakes) are only for scene partners.
drop policy "intakes: shared read" on public.intakes;
create policy "intakes: shared read" on public.intakes
  for select to authenticated
  using (
    exists (
      select 1 from public.profile_shares s
      where s.owner_id = intakes.owner_id and s.recipient_id = (select auth.uid())
    )
    and public.is_scene_partner(owner_id, (select auth.uid()))
  );

drop policy "profile shares: owner grants to a connection" on public.profile_shares;
create policy "profile shares: owner grants to a connection" on public.profile_shares
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.is_scene_partner(owner_id, recipient_id));

-- SceneVibes and scene requests (negotiations) are only for scene partners.
drop policy "scene vibes: shared only with a connection" on public.scene_vibes;
create policy "scene vibes: shared only with a connection" on public.scene_vibes
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and public.is_scene_partner(owner_id, recipient_id)
    and sealed_plan is null and plan_requested_at is null and plan_declined_at is null
    and sealed_check is null and sealed_answer is null and sealed_live is null and sealed_signal is null
  );

drop policy "negotiations: start with a connection" on public.negotiations;
create policy "negotiations: start with a connection" on public.negotiations
  for insert to authenticated
  with check (
    starter_id = (select auth.uid())
    and status = 'open'
    and turn_id = other_id
    and public.is_member(connection_id, starter_id)
    and public.is_member(connection_id, other_id)
    and public.is_scene_partner(starter_id, other_id)
  );

-- Messages, gear sharing and sending designs (scene_requests) stay open to
-- every connection, peers included, as before.

