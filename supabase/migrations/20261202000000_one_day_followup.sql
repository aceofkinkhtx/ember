-- One required follow-up, then more only when asked for (Michael, Dec 2).
--
-- Three days of follow-ups was proving a lot for bottoms. Now each person gets
-- one follow-up the day after the scene. On it, they choose whether they'd
-- like another the next day, up to day 7. Nothing else changes:
--   Top:    post (now), check in with the bottom (+their hours), follow-up (+1 day)
--   bottom: post (now), debrief (+3 hours), follow-up (+1 day)
-- Follow-ups already scheduled for earlier scenes stay as they are.

-- Follow-up days now run 1 to 7 (they were 1 to 3).
alter table public.reminders drop constraint reminders_day_check, add constraint reminders_day_check check (day between 0 and 7);
alter table public.scene_notes drop constraint scene_notes_day_check, add constraint scene_notes_day_check check (day between 0 and 7);

create or replace function public.schedule_after_scene(vibe uuid, checkin_hours int default 12)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  v public.scene_vibes;
  h int := least(greatest(coalesce(checkin_hours, 12), 1), 72);
begin
  select * into v from public.scene_vibes where id = vibe;
  if v.id is null or (me is distinct from v.owner_id and me is distinct from v.recipient_id) then
    raise exception 'This scene is not shared with you.';
  end if;
  insert into public.reminders (user_id, vibe_id, kind, day, due_at) values
    (v.owner_id, v.id, 'post', 0, now()),
    (v.recipient_id, v.id, 'post', 0, now()),
    (v.recipient_id, v.id, 'debrief', 0, now() + interval '3 hours')
  on conflict do nothing;
  if me = v.owner_id then
    insert into public.reminders (user_id, vibe_id, kind, day, due_at)
    values (v.owner_id, v.id, 'checkin', 0, now() + make_interval(hours => h))
    on conflict (user_id, vibe_id, kind, day) do update
      set due_at = public.reminders.created_at + make_interval(hours => h)
      where public.reminders.sent_at is null and public.reminders.done_at is null;
  else
    insert into public.reminders (user_id, vibe_id, kind, day, due_at)
    values (v.owner_id, v.id, 'checkin', 0, now() + interval '12 hours')
    on conflict do nothing;
  end if;
  insert into public.reminders (user_id, vibe_id, kind, day, due_at) values
    (v.owner_id, v.id, 'followup', 1, now() + interval '1 day'),
    (v.recipient_id, v.id, 'followup', 1, now() + interval '1 day')
  on conflict do nothing;
end;
$$;

-- Asking for another follow-up tomorrow: only for yourself, only on a scene
-- you're in, only right after the one before it, and never past day 7.
create function public.request_followup(vibe uuid, next_day int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if next_day < 2 or next_day > 7 then
    raise exception 'Follow-ups go up to day 7.';
  end if;
  if not exists (
    select 1 from public.reminders
    where user_id = me and vibe_id = vibe and kind = 'followup' and day = next_day - 1
  ) then
    raise exception 'There is no follow-up before this one.';
  end if;
  insert into public.reminders (user_id, vibe_id, kind, day, due_at)
  values (me, vibe, 'followup', next_day, now() + interval '1 day')
  on conflict do nothing;
end;
$$;

revoke all on function public.request_followup(uuid, int) from public, anon;
grant execute on function public.request_followup(uuid, int) to authenticated;
