-- Hearts on a partner's gear, and no more "keep out" by the owner (Michael, Dec 1).
--
-- A bottom (or anyone in a scene connection) browsing gear shared with them can
-- heart what they love or mark it "Not for me" (the X, toy_opt_outs). The owner
-- sees both on the connection's page. The owner can no longer keep their own
-- gear out of scenes with one person: the person browsing decides.
--
-- Hearts never block or allow anything in a scene. "Not for me" still does.

-- Only the other person sets "Not for me" now, never the owner.
drop policy "toy opt-outs: owner or partner sets" on public.toy_opt_outs;
create policy "toy opt-outs: partner sets" on public.toy_opt_outs
  for insert to authenticated
  with check (
    set_by = (select auth.uid())
    and public.is_member(connection_id, (select auth.uid()))
    and exists (
      select 1
      from public.toys t
      join public.connections c on c.id = connection_id
      where t.id = toy_id
        and t.owner_id <> (select auth.uid())
        and (t.owner_id = c.user_a or t.owner_id = c.user_b)
        and exists (
          select 1 from public.toy_shares s
          where s.owner_id = t.owner_id and s.recipient_id = (select auth.uid())
        )
    )
  );

-- Any keep-outs the owner set before today come off (there were none live).
delete from public.toy_opt_outs o using public.toys t where t.id = o.toy_id and o.set_by = t.owner_id;

create table public.toy_hearts (
  connection_id uuid not null references public.connections (id) on delete cascade,
  toy_id uuid not null references public.toys (id) on delete cascade,
  set_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (connection_id, toy_id, set_by)
);

alter table public.toy_hearts enable row level security;

create policy "toy hearts: members read" on public.toy_hearts
  for select to authenticated
  using (public.is_member(connection_id, (select auth.uid())));

-- Set by yourself, in a scene connection you're in, on the other person's gear
-- that they share with you.
create policy "toy hearts: partner sets" on public.toy_hearts
  for insert to authenticated
  with check (
    set_by = (select auth.uid())
    and public.is_member(connection_id, (select auth.uid()))
    and exists (
      select 1
      from public.toys t
      join public.connections c on c.id = connection_id
      where t.id = toy_id
        and c.kind = 'scene'
        and t.owner_id <> (select auth.uid())
        and (t.owner_id = c.user_a or t.owner_id = c.user_b)
        and exists (
          select 1 from public.toy_shares s
          where s.owner_id = t.owner_id and s.recipient_id = (select auth.uid())
        )
    )
  );

create policy "toy hearts: only who set it clears" on public.toy_hearts
  for delete to authenticated
  using (set_by = (select auth.uid()));

revoke all on public.toy_hearts from anon, authenticated;
grant select, insert, delete on public.toy_hearts to authenticated;
