-- =====================================================================
-- EmPT database setup
-- Run this once in Supabase: SQL Editor -> New query -> paste -> Run.
-- It is safe to run again later (e.g. after pulling an update).
--
-- FIRST TIME ONLY: change 'you@example.com' near the bottom (section 7)
-- to the email address YOU (the trainer) will sign in with.
-- When re-running to apply an update, you can leave it as it is.
-- =====================================================================

-- 1. Tables ------------------------------------------------------------

-- Who counts as a trainer. Only editable from the Supabase dashboard.
create table if not exists public.trainers (
  email text primary key
);

-- Your clients. A client signs in with the email stored here.
-- Email is optional: you can create a client at their first consult and
-- add the email later, which is what lets them sign in.
create table if not exists public.clients (
  id         uuid primary key default gen_random_uuid(),
  email      text,
  full_name  text not null check (char_length(full_name) between 1 and 100),
  goals      text not null default '',
  created_at timestamptz not null default now()
);
alter table public.clients alter column email drop not null;  -- for databases created before this change
create unique index if not exists clients_email_key on public.clients (lower(email));

-- Extra emails that sign in to a client's account, e.g. a parent of a young
-- client. They see and do exactly what the client can (it's the same account).
-- Only the trainer can read or change this list (see section 4).
create table if not exists public.client_logins (
  email      text primary key check (email = lower(email) and email like '%@%'),
  client_id  uuid not null references public.clients (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists client_logins_client_idx on public.client_logins (client_id);
-- Set by the trainer for clients who should never see or be asked about
-- Team wins (e.g. kids). They can't join community_members.
alter table public.clients add column if not exists no_team_wins boolean not null default false;
-- Whether "On my period" is offered in their after-workout check-in (the
-- trainer turns it off in Edit client, e.g. for male clients).
alter table public.clients add column if not exists show_period boolean not null default true;

-- PRIVATE consult notes. Only the trainer can ever read or write these;
-- clients have no access at all (see section 4).
create table if not exists public.client_notes (
  client_id    uuid primary key references public.clients (id) on delete cascade,
  consult_date date,
  injuries     text not null default '',  -- injuries, conditions, medication
  goals        text not null default '',  -- goals in the client's own words
  lifestyle    text not null default '',  -- training history, job, availability
  other        text not null default '',
  updated_at   timestamptz not null default now()
);
-- How the client pays (private to the trainer, like the rest of this table).
alter table public.client_notes add column if not exists payment_method text
  check (payment_method in ('ezidebit', 'stripe', 'transfer', 'other'));
-- When the trainer last said "Okay, got it" to the client's health-check
-- warning. It shows again only if the client changes their health form after this.
alter table public.client_notes add column if not exists health_seen_at timestamptz;

-- Workouts. "exercises" is a list of objects with string values:
-- { name, exercise_id, sets, reps, pct, rm, load, rest, notes }
-- exercise_id links to the library ('' if none). pct + rm mean
-- "pct% of the client's rm-rep max", e.g. pct '70', rm '1' = 70% of 1RM.
create table if not exists public.workouts (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.clients (id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 120),
  workout_date date,
  notes        text not null default '',
  exercises    jsonb not null default '[]'::jsonb,
  completed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists workouts_client_date_idx on public.workouts (client_id, workout_date);

-- Drafts: hidden from the client until the trainer publishes them.
-- Workouts that existed before this column was added stay published;
-- every NEW workout starts as a draft unless it is saved as published.
alter table public.workouts add column if not exists is_draft boolean not null default false;
alter table public.workouts alter column is_draft set default true;

-- Programs: a block of the same workouts every week (only loads change).
-- The trainer writes one workout per training day (templates), then sends
-- it to the client, who picks their training days and a start date;
-- schedule_program() then creates the dated workouts.
--   status: 'draft' (only the trainer sees it), 'offered' (waiting for the
--   client to pick days), 'scheduled' (on the calendar).
--   templates: [{ title, notes, exercises }], one per training day.
--   training_days: ISO weekdays, 1 = Monday … 7 = Sunday.
create table if not exists public.programs (
  id            uuid primary key default gen_random_uuid(),
  client_id     uuid not null references public.clients (id) on delete cascade,
  title         text not null check (char_length(title) between 1 and 120),
  notes         text not null default '' check (char_length(notes) <= 2000),
  weeks         int not null default 4 check (weeks between 1 and 26),
  days_per_week int not null default 3 check (days_per_week between 1 and 7),
  templates     jsonb not null default '[]'::jsonb,
  status        text not null default 'draft' check (status in ('draft', 'offered', 'scheduled')),
  training_days int[],
  start_date    date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists programs_client_idx on public.programs (client_id);

-- Which program (and week of it) a workout came from, and the day it was
-- first planned for: clients can move a workout up to 14 days either side.
alter table public.workouts add column if not exists program_id uuid references public.programs (id) on delete set null;
alter table public.workouts add column if not exists program_week int;
alter table public.workouts add column if not exists planned_date date;
-- Who added the workout: the trainer, or the client (their own extra session).
alter table public.workouts add column if not exists added_by text not null default 'trainer' check (added_by in ('trainer', 'client'));
-- 'import': a past session brought over from Trainerize. It is history only:
-- its set_logs feed "Last" and lift history, but the app leaves it off the
-- calendar, streaks, Rexy, milestones and the activity feed.
alter table public.workouts drop constraint if exists workouts_added_by_check;
alter table public.workouts add constraint workouts_added_by_check check (added_by in ('trainer', 'client', 'import'));

-- Exercise library: one row per exercise, with an optional demo video
-- link and coaching cues. Clients can read it; only the trainer edits it.
create table if not exists public.exercises (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 100),
  video_url  text not null default '',
  cues       text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists exercises_name_key on public.exercises (lower(name));
-- Barbell exercises show clients a plate calculator. null = decide from the
-- exercise name (the app recognises squats, deadlifts, bench press etc.).
alter table public.exercises add column if not exists is_barbell boolean;
-- Exercises done with no weight (bands, bodyweight, stretches, foam
-- rolling): clients get no kg box. null = decide from the exercise name.
alter table public.exercises add column if not exists uses_weight boolean;
-- The exercise's picture: a file name in icons/exercises/ (e.g. back-squat.svg).
alter table public.exercises add column if not exists icon text check (icon is null or icon ~ '^[a-z0-9-]+\.svg$');

-- Rep maxes (1RM, 3RM, 5RM…) per client and exercise. Each test is a new
-- row, so history is kept; the latest one for a rep count is "current".
-- source: 'trainer' (entered by the trainer), 'client' (entered by the
-- client) or 'logged' (a new best spotted in a logged workout).
create table if not exists public.client_maxes (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  reps        int not null check (reps between 1 and 20),
  weight_kg   numeric(6, 2) not null check (weight_kg > 0 and weight_kg < 1000),
  tested_on   date not null default current_date,
  source      text not null default 'trainer' check (source in ('trainer', 'client', 'logged')),
  created_at  timestamptz not null default now()
);
create index if not exists client_maxes_lookup_idx on public.client_maxes (client_id, exercise_id, reps, tested_on);

-- Chat messages between you and each client.
create table if not exists public.messages (
  id         bigint generated always as identity primary key,
  client_id  uuid not null references public.clients (id) on delete cascade,
  sender     text not null check (sender in ('trainer', 'client')),
  body       text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists messages_client_created_idx on public.messages (client_id, created_at);
-- A trainer comment on one finished workout (from the workout window). It is
-- an ordinary chat message too, so the client sees it in Chat.
alter table public.messages add column if not exists workout_id uuid references public.workouts (id) on delete set null;
create index if not exists messages_workout_idx on public.messages (workout_id) where workout_id is not null;

-- What the client actually did: one row per logged set.
-- exercise_index is the exercise's position in the workout.
create table if not exists public.set_logs (
  id             bigint generated always as identity primary key,
  client_id      uuid not null references public.clients (id) on delete cascade,
  workout_id     uuid not null references public.workouts (id) on delete cascade,
  exercise_index int not null check (exercise_index >= 0),
  exercise_id    uuid references public.exercises (id) on delete set null,
  exercise_name  text not null,
  set_number     int not null check (set_number between 1 and 50),
  weight_kg      numeric(6, 2) check (weight_kg >= 0 and weight_kg < 1000),
  reps           int check (reps between 0 and 1000),
  rpe            numeric(3, 1) check (rpe between 1 and 10),
  created_at     timestamptz not null default now()
);
create index if not exists set_logs_client_idx on public.set_logs (client_id, created_at);
create index if not exists set_logs_workout_idx on public.set_logs (workout_id);

-- The client's comments and "how were you feeling?" check-in for a
-- workout. Only that client and the trainer can see it.
-- factors holds short keys such as 'period', 'night_shift', 'tired'
-- (the app turns them into labels).
create table if not exists public.workout_feedback (
  workout_id   uuid primary key references public.workouts (id) on delete cascade,
  client_id    uuid not null references public.clients (id) on delete cascade,
  comment      text not null default '' check (char_length(comment) <= 4000),
  factors      text[] not null default '{}' check (coalesce(array_length(factors, 1), 0) <= 20),
  factors_note text not null default '' check (char_length(factors_note) <= 1000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists workout_feedback_client_idx on public.workout_feedback (client_id);
-- How hard the whole workout felt, 1–10 (asked once at the end of a workout).
alter table public.workout_feedback add column if not exists effort smallint check (effort between 1 and 10);

-- Notice board posts from the trainer. client_ids is null for "everyone",
-- otherwise the post is only shown to the clients listed.
create table if not exists public.announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(title) between 1 and 120),
  body       text not null default '' check (char_length(body) <= 5000),
  pinned     boolean not null default false,
  client_ids uuid[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists announcements_created_idx on public.announcements (created_at desc);

-- Booked training sessions. The trainer books, edits and deletes them;
-- clients can see their own and cancel them (only through
-- cancel_session(), below, which also notifies the other person in chat).
create table if not exists public.sessions (
  id            uuid primary key default gen_random_uuid(),
  client_id     uuid not null references public.clients (id) on delete cascade,
  starts_at     timestamptz not null,
  duration_min  int not null default 60 check (duration_min between 5 and 600),
  location      text not null default '' check (char_length(location) <= 200),
  notes         text not null default '' check (char_length(notes) <= 2000),
  status        text not null default 'booked' check (status in ('booked', 'cancelled')),
  cancelled_at  timestamptz,
  cancelled_by  text check (cancelled_by in ('client', 'trainer')),
  cancel_reason text not null default '' check (char_length(cancel_reason) <= 500),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists sessions_client_start_idx on public.sessions (client_id, starts_at);
create index if not exists sessions_start_idx on public.sessions (starts_at);

-- Rest weeks: weeks the trainer marks as a holiday, illness or deload week.
-- They pause a client's streak instead of breaking it. week_start is a Monday.
create table if not exists public.excused_weeks (
  client_id  uuid not null references public.clients (id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  created_at timestamptz not null default now(),
  primary key (client_id, week_start)
);

-- The client's health form, filled in on first sign-in: birthday,
-- pre-exercise screening (APSS stage 1), injuries and medical, goals and
-- lifestyle, emergency contact. Only that client and the trainer can read it.
-- screening is {question_key: true/false}; screening_flag is worked out by
-- the database (any "yes"), so it can't be set by hand.
create table if not exists public.client_health (
  client_id          uuid primary key references public.clients (id) on delete cascade,
  birthday           date check (birthday between '1900-01-01' and current_date + 1),
  screening          jsonb not null default '{}'::jsonb check (jsonb_typeof(screening) = 'object'),
  screening_flag     boolean generated always as (jsonb_path_exists(screening, '$.* ? (@ == true)')) stored,
  pregnancy          text not null default '' check (pregnancy in ('', 'no', 'pregnant', 'postnatal')),
  injuries           text not null default '' check (char_length(injuries) <= 3000),
  medical            text not null default '' check (char_length(medical) <= 3000),
  goals              text not null default '' check (char_length(goals) <= 3000),
  training_history   text not null default '' check (char_length(training_history) <= 3000),
  lifestyle          text not null default '' check (char_length(lifestyle) <= 3000),
  availability       text not null default '' check (char_length(availability) <= 1000),
  emergency_name     text not null default '' check (char_length(emergency_name) <= 200),
  emergency_relation text not null default '' check (char_length(emergency_relation) <= 100),
  emergency_phone    text not null default '' check (char_length(emergency_phone) <= 50),
  completed_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- Community: clients who have chosen to share their wins with other clients.
-- No row means nothing of theirs appears in the feed.
create table if not exists public.community_members (
  client_id uuid primary key references public.clients (id) on delete cascade,
  joined_at timestamptz not null default now()
);

-- The community feed: personal bests, streak seals, finished programs and
-- workout milestones (posted by the app for sharing clients), plus the
-- trainer's shout-outs (client_id null). display_name is the client's first
-- name, filled in by the database. key stops the same win posting twice.
create table if not exists public.wins (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid references public.clients (id) on delete cascade,
  kind         text not null check (kind in ('pb', 'seal', 'program', 'milestone', 'shoutout')),
  key          text check (char_length(key) <= 200),
  title        text not null check (char_length(title) between 1 and 300),
  display_name text not null default '',
  created_at   timestamptz not null default now(),
  unique (client_id, key),
  check ((kind = 'shoutout') = (client_id is null))
);
create index if not exists wins_created_idx on public.wins (created_at desc);

-- Reactions on wins. client_id null means the trainer reacted.
create table if not exists public.win_reactions (
  win_id     uuid not null references public.wins (id) on delete cascade,
  client_id  uuid references public.clients (id) on delete cascade,
  emoji      text not null check (emoji in ('🙌', '🔥', '💪', '👏')),
  created_at timestamptz not null default now()
);
create unique index if not exists win_reactions_once
  on public.win_reactions (win_id, coalesce(client_id, '00000000-0000-0000-0000-000000000000'::uuid), emoji);

-- 2. Helper functions -------------------------------------------------

-- Is the signed-in user the trainer?
create or replace function public.is_trainer()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.trainers t
    where lower(t.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- The client record belonging to the signed-in user (null if none): their
-- own email, or an extra login (client_logins) such as a parent's.
create or replace function public.my_client_id()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select c.id from public.clients c where lower(c.email) = lower(coalesce(auth.jwt() ->> 'email', ''))),
    (select l.client_id from public.client_logins l where l.email = lower(coalesce(auth.jwt() ->> 'email', '')))
  );
$$;

-- Lets a client (or the trainer) tick a workout off as done / not done,
-- without giving clients permission to edit anything else.
-- Marking a workout done can also put it on the day it was done (p_date,
-- the client's "today"), so a catch-up workout shows on the day it was
-- actually done. planned_date keeps the day it was first planned.
drop function if exists public.set_workout_completed(uuid, boolean);
create or replace function public.set_workout_completed(p_workout_id uuid, p_done boolean, p_date date default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_date is not null and (p_date < current_date - 1 or p_date > current_date + 1) then
    raise exception 'That day doesn''t look right';
  end if;
  update public.workouts
     set completed_at = case when p_done then now() else null end,
         planned_date = case when p_done and p_date is not null then coalesce(planned_date, workout_date) else planned_date end,
         workout_date = case when p_done and p_date is not null then p_date else workout_date end
   where id = p_workout_id
     and (public.is_trainer() or (client_id = public.my_client_id() and not is_draft));
  if not found then
    raise exception 'Workout not found';
  end if;
end;
$$;

-- Cancels a session. Clients can cancel their own upcoming sessions; the
-- trainer can cancel any. A chat message is posted so the other person is
-- notified (it appears as a new message). p_label is the session's date and
-- time as shown on the canceller's screen, so it reads in their time zone.
create or replace function public.cancel_session(p_session_id uuid, p_reason text default '', p_label text default '')
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  s public.sessions;
  by_trainer boolean := public.is_trainer();
  reason text := left(btrim(coalesce(p_reason, '')), 500);
  label text := left(btrim(coalesce(p_label, '')), 80);
begin
  select * into s from public.sessions where id = p_session_id for update;
  if not found or (not by_trainer and s.client_id is distinct from public.my_client_id()) then
    raise exception 'Session not found';
  end if;
  if s.status <> 'booked' then
    raise exception 'This session is already cancelled';
  end if;
  if not by_trainer and s.starts_at < now() then
    raise exception 'This session has already started, so it can''t be cancelled here. Send a message instead.';
  end if;
  if label = '' then
    label := to_char(s.starts_at, 'YYYY-MM-DD HH24:MI UTC');
  end if;

  update public.sessions
     set status = 'cancelled', cancelled_at = now(),
         cancelled_by = case when by_trainer then 'trainer' else 'client' end,
         cancel_reason = reason
   where id = p_session_id;

  insert into public.messages (client_id, sender, body)
  values (
    s.client_id,
    case when by_trainer then 'trainer' else 'client' end,
    case when by_trainer then 'Session cancelled: ' || label else 'I''ve cancelled my session on ' || label end
      || case when reason <> '' then E'\nReason: ' || reason else '' end
  );
end;
$$;

-- Puts a program on the calendar: one workout per picked weekday, from the
-- start date, in order (A, B, C, A, B, C, …) until every week is filled.
-- The client (for their own offered program) or the trainer can call it.
create or replace function public.schedule_program(p_program_id uuid, p_days int[], p_start date)
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  pr public.programs;
  by_trainer boolean := public.is_trainer();
  days int[];
  d date;
  i int := 0;
  total int;
  t jsonb;
begin
  select * into pr from public.programs where id = p_program_id for update;
  if not found or (not by_trainer and (pr.client_id is distinct from public.my_client_id() or pr.status = 'draft')) then
    raise exception 'Program not found';
  end if;
  if pr.status = 'scheduled' then
    raise exception 'This program is already on the calendar';
  end if;
  if pr.status = 'past' then
    raise exception 'This program is finished';
  end if;
  if pr.ongoing then
    raise exception 'This program is ongoing: start it with start_program_ongoing()';
  end if;
  select array_agg(x order by x) into days from (select distinct unnest(p_days) as x) s where x between 1 and 7;
  if coalesce(array_length(days, 1), 0) <> pr.days_per_week then
    raise exception 'Pick exactly % days', pr.days_per_week;
  end if;
  if jsonb_array_length(pr.templates) <> pr.days_per_week then
    raise exception 'This program isn''t finished yet';
  end if;
  if p_start is null or p_start < current_date - 1 or p_start > current_date + 90 then
    raise exception 'Choose a start date from today onwards';
  end if;

  total := pr.weeks * pr.days_per_week;
  d := p_start;
  while i < total loop
    if extract(isodow from d)::int = any (days) then
      t := pr.templates -> (i % pr.days_per_week);
      insert into public.workouts (client_id, title, workout_date, planned_date, notes, exercises, is_draft, program_id, program_week)
      values (pr.client_id, coalesce(nullif(t ->> 'title', ''), 'Workout'), d, d, coalesce(t ->> 'notes', ''),
              coalesce(t -> 'exercises', '[]'::jsonb), false, pr.id, i / pr.days_per_week + 1);
      i := i + 1;
    end if;
    d := d + 1;
  end loop;

  perform public.end_ongoing_programs(pr.client_id, pr.id);
  update public.programs set status = 'scheduled', training_days = days, start_date = p_start where id = pr.id;
  return total;
end;
$$;

-- Starting a program without set days ("Skip, I'll do them when I can"). Its workouts
-- start with no day; the client puts each on a day when they plan it, or it
-- gets the day they log it.
alter table public.programs add column if not exists flexible boolean not null default false;
-- 'past': a finished block shown to the client read-only under Past programs
-- (e.g. old blocks brought over from Trainerize). start_date + weeks give its
-- dates; it has no workouts of its own. Past blocks may have more than 7
-- workouts (some old Trainerize blocks had 8).
alter table public.programs drop constraint if exists programs_status_check;
alter table public.programs add constraint programs_status_check check (status in ('draft', 'offered', 'scheduled', 'past'));
alter table public.programs drop constraint if exists programs_days_per_week_check;
alter table public.programs add constraint programs_days_per_week_check check (days_per_week between 1 and 7 or (status = 'past' and days_per_week between 1 and 14));
create or replace function public.start_program_flexible(p_program_id uuid)
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  pr public.programs;
  by_trainer boolean := public.is_trainer();
  i int := 0;
  total int;
  t jsonb;
begin
  select * into pr from public.programs where id = p_program_id for update;
  if not found or (not by_trainer and (pr.client_id is distinct from public.my_client_id() or pr.status = 'draft')) then
    raise exception 'Program not found';
  end if;
  if pr.status = 'scheduled' then
    raise exception 'This program is already started';
  end if;
  if pr.status = 'past' then
    raise exception 'This program is finished';
  end if;
  if pr.ongoing then
    raise exception 'This program is ongoing: start it with start_program_ongoing()';
  end if;
  if jsonb_array_length(pr.templates) <> pr.days_per_week then
    raise exception 'This program isn''t finished yet';
  end if;
  total := pr.weeks * pr.days_per_week;
  while i < total loop
    t := pr.templates -> (i % pr.days_per_week);
    insert into public.workouts (client_id, title, workout_date, planned_date, notes, exercises, is_draft, program_id, program_week)
    values (pr.client_id, coalesce(nullif(t ->> 'title', ''), 'Workout'), null, null, coalesce(t ->> 'notes', ''),
            coalesce(t -> 'exercises', '[]'::jsonb), false, pr.id, i / pr.days_per_week + 1);
    i := i + 1;
  end loop;
  perform public.end_ongoing_programs(pr.client_id, pr.id);
  update public.programs set status = 'scheduled', flexible = true, training_days = null, start_date = current_date where id = pr.id;
  return total;
end;
$$;
revoke execute on function public.start_program_flexible(uuid) from public, anon;
grant execute on function public.start_program_flexible(uuid) to authenticated;

-- Ongoing programs: no set length. The client starts any of its workouts
-- whenever they train (start_ongoing_workout), and it's logged on that day.
-- It runs until the trainer ends it or the client starts another program,
-- then it becomes 'past' with ended_on set.
alter table public.programs add column if not exists ongoing boolean not null default false;
alter table public.programs add column if not exists ended_on date;
-- Which of the program's workouts (0 = A, 1 = B…) a workout came from.
alter table public.workouts add column if not exists program_day int;

-- Moves a client's running ongoing program(s) to Past programs.
create or replace function public.end_ongoing_programs(p_client_id uuid, p_except uuid default null)
returns void
language sql security definer set search_path = ''
as $$
  update public.programs set status = 'past', ended_on = current_date
  where client_id = p_client_id and ongoing and status = 'scheduled' and id is distinct from p_except;
$$;
revoke execute on function public.end_ongoing_programs(uuid, uuid) from public, anon, authenticated;

create or replace function public.start_program_ongoing(p_program_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  pr public.programs;
  by_trainer boolean := public.is_trainer();
begin
  select * into pr from public.programs where id = p_program_id for update;
  if not found or (not by_trainer and (pr.client_id is distinct from public.my_client_id() or pr.status <> 'offered')) then
    raise exception 'Program not found';
  end if;
  if not pr.ongoing then
    raise exception 'This program has set weeks: pick days for it instead';
  end if;
  if pr.status not in ('draft', 'offered') then
    raise exception 'This program is already started';
  end if;
  if jsonb_array_length(pr.templates) <> pr.days_per_week then
    raise exception 'This program isn''t finished yet';
  end if;
  perform public.end_ongoing_programs(pr.client_id, pr.id);
  update public.programs set status = 'scheduled', training_days = null, start_date = current_date, ended_on = null where id = pr.id;
end;
$$;
revoke execute on function public.start_program_ongoing(uuid) from public, anon;
grant execute on function public.start_program_ongoing(uuid) to authenticated;

-- Last opened: when each client last opened the app (the trainer sees it on
-- the client's page). The app calls mark_seen() when a client opens it.
alter table public.clients add column if not exists last_seen_at timestamptz;

create or replace function public.mark_seen()
returns void
language sql security definer set search_path = ''
as $$
  update public.clients set last_seen_at = now() where id = public.my_client_id();
$$;
revoke execute on function public.mark_seen() from public, anon;
grant execute on function public.mark_seen() to authenticated;

-- Exercises clients add themselves: a client can put an exercise that isn't
-- in the library into their own workout (name only, no exercise_id) and log
-- it. When the trainer adds it to the library (or says it's the same as one
-- already there), this points those workouts' set_logs at that exercise.
create or replace function public.link_exercise_logs(p_workout_ids uuid[], p_old_name text, p_exercise_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_trainer() then
    raise exception 'Only the trainer can do this';
  end if;
  update public.set_logs l
     set exercise_id = e.id, exercise_name = e.name
    from public.exercises e
   where e.id = p_exercise_id
     and l.workout_id = any (p_workout_ids)
     and lower(trim(l.exercise_name)) = lower(trim(p_old_name));
end;
$$;
revoke execute on function public.link_exercise_logs(uuid[], text, uuid) from public, anon;
grant execute on function public.link_exercise_logs(uuid[], text, uuid) to authenticated;

-- Starts (or plans) one workout of a running ongoing program on a day
-- (today by default). Returns the workout's id. Re-uses an unfinished copy
-- of the same workout on that day, and clears unfinished copies from
-- earlier days that have nothing logged, so nothing shows as missed.
create or replace function public.start_ongoing_workout(p_program_id uuid, p_day int, p_date date default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  pr public.programs;
  by_trainer boolean := public.is_trainer();
  d date := coalesce(p_date, current_date);
  t jsonb;
  wid uuid;
begin
  select * into pr from public.programs where id = p_program_id;
  if not found or (not by_trainer and pr.client_id is distinct from public.my_client_id()) then
    raise exception 'Program not found';
  end if;
  if not pr.ongoing or pr.status <> 'scheduled' then
    raise exception 'This program isn''t running';
  end if;
  if p_day is null or p_day < 0 or p_day >= jsonb_array_length(pr.templates) then
    raise exception 'Workout not found';
  end if;
  if not by_trainer and (d < current_date - 1 or d > current_date + 56) then
    raise exception 'Choose a day from today up to 8 weeks ahead';
  end if;
  delete from public.workouts w
  where w.program_id = pr.id and w.completed_at is null and w.workout_date < current_date - 1
    and not exists (select 1 from public.set_logs s where s.workout_id = w.id);
  select id into wid from public.workouts
  where program_id = pr.id and program_day = p_day and workout_date = d and completed_at is null
  limit 1;
  if wid is not null then
    return wid;
  end if;
  t := pr.templates -> p_day;
  insert into public.workouts (client_id, title, workout_date, planned_date, notes, exercises, is_draft, program_id, program_day)
  values (pr.client_id, coalesce(nullif(t ->> 'title', ''), 'Workout'), d, d, coalesce(t ->> 'notes', ''),
          coalesce(t -> 'exercises', '[]'::jsonb), false, pr.id, p_day)
  returning id into wid;
  return wid;
end;
$$;
revoke execute on function public.start_ongoing_workout(uuid, int, date) from public, anon;
grant execute on function public.start_ongoing_workout(uuid, int, date) to authenticated;

-- Moves a workout to another day. Clients can move their own published,
-- unfinished workouts up to 14 days either side of the day first planned,
-- and not into the past. Workouts in a program started without set days can go on any
-- day from today (up to 8 weeks ahead), or back to "not planned" (null).
-- The trainer can move any workout anywhere.
create or replace function public.move_workout(p_workout_id uuid, p_date date)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  w public.workouts;
  by_trainer boolean := public.is_trainer();
  anchor date;
  flex boolean := false;
begin
  select * into w from public.workouts where id = p_workout_id for update;
  if not found or (not by_trainer and (w.client_id is distinct from public.my_client_id() or w.is_draft)) then
    raise exception 'Workout not found';
  end if;
  if w.program_id is not null then
    select coalesce(p.flexible, false) into flex from public.programs p where p.id = w.program_id;
  end if;
  if p_date is null and not flex then
    raise exception 'Choose a day';
  end if;
  if not by_trainer then
    if w.completed_at is not null then
      raise exception 'This workout is already done';
    end if;
    if p_date is not null and p_date < current_date - 1 then
      raise exception 'Choose a day from today onwards';
    end if;
    if flex then
      if p_date is not null and p_date > current_date + 56 then
        raise exception 'Plan workouts up to 8 weeks ahead';
      end if;
    else
      anchor := coalesce(w.planned_date, w.workout_date, p_date);
      if p_date < anchor - 14 or p_date > anchor + 14 then
        raise exception 'Workouts can be moved up to 2 weeks either side of their planned day';
      end if;
    end if;
  end if;
  update public.workouts
     set workout_date = p_date,
         planned_date = case when flex then planned_date else coalesce(planned_date, workout_date, p_date) end
   where id = p_workout_id;
end;
$$;

-- Keep workouts.updated_at current.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists workouts_touch_updated_at on public.workouts;
create trigger workouts_touch_updated_at
  before update on public.workouts
  for each row execute function public.touch_updated_at();

drop trigger if exists exercises_touch_updated_at on public.exercises;
create trigger exercises_touch_updated_at
  before update on public.exercises
  for each row execute function public.touch_updated_at();

drop trigger if exists workout_feedback_touch_updated_at on public.workout_feedback;
create trigger workout_feedback_touch_updated_at
  before update on public.workout_feedback
  for each row execute function public.touch_updated_at();
drop trigger if exists client_health_touch_updated_at on public.client_health;
create trigger client_health_touch_updated_at
  before update on public.client_health
  for each row execute function public.touch_updated_at();

drop trigger if exists announcements_touch_updated_at on public.announcements;
create trigger announcements_touch_updated_at
  before update on public.announcements
  for each row execute function public.touch_updated_at();

drop trigger if exists sessions_touch_updated_at on public.sessions;
create trigger sessions_touch_updated_at
  before update on public.sessions
  for each row execute function public.touch_updated_at();

drop trigger if exists programs_touch_updated_at on public.programs;
create trigger programs_touch_updated_at
  before update on public.programs
  for each row execute function public.touch_updated_at();

drop trigger if exists client_notes_touch_updated_at on public.client_notes;
create trigger client_notes_touch_updated_at
  before update on public.client_notes
  for each row execute function public.touch_updated_at();

-- Is this client sharing their wins? Used by the feed's policies without
-- letting clients read the community_members table itself.
create or replace function public.shares_wins(p_client_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.community_members m where m.client_id = p_client_id);
$$;

-- Wins show the client's first name only. Set here so it can't be faked.
create or replace function public.set_win_name()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.display_name := '';
  if new.client_id is not null then
    select coalesce(split_part(btrim(c.full_name), ' ', 1), '') into new.display_name
      from public.clients c where c.id = new.client_id;
  end if;
  return new;
end;
$$;
drop trigger if exists wins_set_name on public.wins;
create trigger wins_set_name
  before insert or update on public.wins
  for each row execute function public.set_win_name();

-- 3. Invite-only sign-up ----------------------------------------------
-- Only the trainer and clients you've added can create an account.
create or replace function public.only_invited_signups()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.trainers where lower(email) = lower(new.email))
     and not exists (select 1 from public.clients where lower(email) = lower(new.email))
     and not exists (select 1 from public.client_logins where email = lower(new.email)) then
    raise exception 'This email has not been invited to EmPT';
  end if;
  return new;
end;
$$;

drop trigger if exists only_invited_signups on auth.users;
create trigger only_invited_signups
  before insert on auth.users
  for each row execute function public.only_invited_signups();

-- 4. Row level security -----------------------------------------------
-- Clients only ever see their own data. The trainer sees everything.
alter table public.trainers enable row level security;
alter table public.clients  enable row level security;
alter table public.workouts enable row level security;
alter table public.messages enable row level security;
alter table public.client_notes enable row level security;
alter table public.client_logins enable row level security;
drop policy if exists "client_logins: trainer only" on public.client_logins;
create policy "client_logins: trainer only" on public.client_logins
  for all to authenticated using (public.is_trainer()) with check (public.is_trainer());
grant select, insert, update, delete on public.client_logins to authenticated;
alter table public.exercises enable row level security;
alter table public.client_maxes enable row level security;
alter table public.set_logs enable row level security;
alter table public.workout_feedback enable row level security;
alter table public.announcements enable row level security;
alter table public.sessions enable row level security;
alter table public.programs enable row level security;
alter table public.excused_weeks enable row level security;
alter table public.client_health enable row level security;

-- Health form: the client reads, adds and updates their own; the trainer
-- can do anything (e.g. add a birthday). Nobody else sees it.
drop policy if exists "client_health: read own or trainer" on public.client_health;
create policy "client_health: read own or trainer" on public.client_health
  for select to authenticated
  using (public.is_trainer() or client_id = public.my_client_id());
drop policy if exists "client_health: add own or trainer" on public.client_health;
create policy "client_health: add own or trainer" on public.client_health
  for insert to authenticated
  with check (public.is_trainer() or client_id = public.my_client_id());
drop policy if exists "client_health: edit own or trainer" on public.client_health;
create policy "client_health: edit own or trainer" on public.client_health
  for update to authenticated
  using (public.is_trainer() or client_id = public.my_client_id())
  with check (public.is_trainer() or client_id = public.my_client_id());
drop policy if exists "client_health: trainer removes" on public.client_health;
create policy "client_health: trainer removes" on public.client_health
  for delete to authenticated
  using (public.is_trainer());
alter table public.community_members enable row level security;
alter table public.wins enable row level security;
alter table public.win_reactions enable row level security;

-- Community: a client joins or leaves themselves and sees only their own
-- membership; the trainer sees who is sharing (and can remove someone).
drop policy if exists "community_members: read own or trainer" on public.community_members;
create policy "community_members: read own or trainer" on public.community_members
  for select to authenticated
  using (public.is_trainer() or client_id = public.my_client_id());
drop policy if exists "community_members: join" on public.community_members;
create policy "community_members: join" on public.community_members
  for insert to authenticated
  with check (client_id = public.my_client_id()
    and not exists (select 1 from public.clients c where c.id = client_id and c.no_team_wins));
drop policy if exists "community_members: leave" on public.community_members;
create policy "community_members: leave" on public.community_members
  for delete to authenticated
  using (public.is_trainer() or client_id = public.my_client_id());

-- Wins: current clients and the trainer see shout-outs and the wins of
-- clients who are still sharing (leaving hides their past wins). Wins are
-- only posted for sharing clients: by the client themselves or the trainer.
-- Shout-outs come from the trainer. The client or the trainer can remove a win.
drop policy if exists "wins: read" on public.wins;
create policy "wins: read" on public.wins
  for select to authenticated
  using (public.is_trainer() or (public.my_client_id() is not null and (client_id is null or public.shares_wins(client_id))));
drop policy if exists "wins: post" on public.wins;
create policy "wins: post" on public.wins
  for insert to authenticated
  with check (
    (kind = 'shoutout' and public.is_trainer())
    or (kind <> 'shoutout' and public.shares_wins(client_id) and (public.is_trainer() or client_id = public.my_client_id()))
  );
drop policy if exists "wins: remove" on public.wins;
create policy "wins: remove" on public.wins
  for delete to authenticated
  using (public.is_trainer() or client_id = public.my_client_id());

-- Reactions: visible wherever the win is. Sharing clients react as
-- themselves; the trainer reacts with client_id null.
drop policy if exists "win_reactions: read" on public.win_reactions;
create policy "win_reactions: read" on public.win_reactions
  for select to authenticated
  using (exists (select 1 from public.wins w where w.id = win_id));
drop policy if exists "win_reactions: react" on public.win_reactions;
create policy "win_reactions: react" on public.win_reactions
  for insert to authenticated
  with check (
    exists (select 1 from public.wins w where w.id = win_id)
    and ((client_id is null and public.is_trainer())
      or (client_id = public.my_client_id() and public.shares_wins(client_id)))
  );
drop policy if exists "win_reactions: undo" on public.win_reactions;
create policy "win_reactions: undo" on public.win_reactions
  for delete to authenticated
  using ((client_id is null and public.is_trainer()) or client_id = public.my_client_id());

-- Rest weeks: the client sees their own; only the trainer writes.
drop policy if exists "excused_weeks: read own or trainer" on public.excused_weeks;
create policy "excused_weeks: read own or trainer" on public.excused_weeks
  for select to authenticated
  using (public.is_trainer() or client_id = public.my_client_id());
drop policy if exists "excused_weeks: trainer writes" on public.excused_weeks;
create policy "excused_weeks: trainer writes" on public.excused_weeks
  for all to authenticated
  using (public.is_trainer()) with check (public.is_trainer());

-- Programs: the client sees their own once it's been sent to them; only the
-- trainer writes (clients schedule through schedule_program()).
drop policy if exists "programs: read own or trainer" on public.programs;
create policy "programs: read own or trainer" on public.programs
  for select to authenticated
  using (public.is_trainer() or (client_id = public.my_client_id() and status <> 'draft'));
drop policy if exists "programs: trainer writes" on public.programs;
create policy "programs: trainer writes" on public.programs
  for all to authenticated
  using (public.is_trainer()) with check (public.is_trainer());

-- Sessions: clients see their own (and cancel through cancel_session());
-- only the trainer books, edits and deletes.
drop policy if exists "sessions: read own or trainer" on public.sessions;
create policy "sessions: read own or trainer" on public.sessions
  for select to authenticated
  using (public.is_trainer() or client_id = public.my_client_id());
drop policy if exists "sessions: trainer writes" on public.sessions;
create policy "sessions: trainer writes" on public.sessions
  for all to authenticated
  using (public.is_trainer()) with check (public.is_trainer());

-- Notice board: current clients read posts for everyone or addressed to
-- them (removed clients see nothing); only the trainer writes.
drop policy if exists "announcements: read" on public.announcements;
create policy "announcements: read" on public.announcements
  for select to authenticated
  using (public.is_trainer() or (public.my_client_id() is not null and (client_ids is null or public.my_client_id() = any (client_ids))));
drop policy if exists "announcements: trainer writes" on public.announcements;
create policy "announcements: trainer writes" on public.announcements
  for all to authenticated
  using (public.is_trainer()) with check (public.is_trainer());

-- Workout feedback: the client writes their own (for their own published
-- workouts); the trainer can read it all.
drop policy if exists "workout_feedback: read own or trainer" on public.workout_feedback;
create policy "workout_feedback: read own or trainer" on public.workout_feedback
  for select to authenticated
  using (public.is_trainer() or client_id = public.my_client_id());
drop policy if exists "workout_feedback: client adds" on public.workout_feedback;
create policy "workout_feedback: client adds" on public.workout_feedback
  for insert to authenticated
  with check (client_id = public.my_client_id() and exists (
    select 1 from public.workouts w
    where w.id = workout_id and w.client_id = public.my_client_id() and not w.is_draft));
drop policy if exists "workout_feedback: client edits" on public.workout_feedback;
create policy "workout_feedback: client edits" on public.workout_feedback
  for update to authenticated
  using (client_id = public.my_client_id())
  with check (client_id = public.my_client_id() and exists (
    select 1 from public.workouts w
    where w.id = workout_id and w.client_id = public.my_client_id() and not w.is_draft));
drop policy if exists "workout_feedback: remove" on public.workout_feedback;
create policy "workout_feedback: remove" on public.workout_feedback
  for delete to authenticated
  using (public.is_trainer() or client_id = public.my_client_id());

-- Exercise library: everyone signed in can read; only the trainer edits.
drop policy if exists "exercises: read" on public.exercises;
create policy "exercises: read" on public.exercises
  for select to authenticated using (true);
drop policy if exists "exercises: trainer writes" on public.exercises;
create policy "exercises: trainer writes" on public.exercises
  for all to authenticated
  using (public.is_trainer()) with check (public.is_trainer());

-- Rep maxes: clients see and add their own; they can remove the ones they
-- added (or that were logged), but not ones the trainer entered.
drop policy if exists "client_maxes: read own or trainer" on public.client_maxes;
create policy "client_maxes: read own or trainer" on public.client_maxes
  for select to authenticated
  using (public.is_trainer() or client_id = public.my_client_id());
drop policy if exists "client_maxes: add" on public.client_maxes;
create policy "client_maxes: add" on public.client_maxes
  for insert to authenticated
  with check (public.is_trainer() or (client_id = public.my_client_id() and source in ('client', 'logged')));
drop policy if exists "client_maxes: trainer edits" on public.client_maxes;
create policy "client_maxes: trainer edits" on public.client_maxes
  for update to authenticated
  using (public.is_trainer()) with check (public.is_trainer());
drop policy if exists "client_maxes: remove" on public.client_maxes;
create policy "client_maxes: remove" on public.client_maxes
  for delete to authenticated
  using (public.is_trainer() or (client_id = public.my_client_id() and source <> 'trainer'));

-- Logged sets: clients log against their own published workouts only.
drop policy if exists "set_logs: read own or trainer" on public.set_logs;
create policy "set_logs: read own or trainer" on public.set_logs
  for select to authenticated
  using (public.is_trainer() or client_id = public.my_client_id());
drop policy if exists "set_logs: add" on public.set_logs;
create policy "set_logs: add" on public.set_logs
  for insert to authenticated
  with check (
    public.is_trainer()
    or (client_id = public.my_client_id() and exists (
      select 1 from public.workouts w
      where w.id = workout_id and w.client_id = public.my_client_id() and not w.is_draft))
  );
drop policy if exists "set_logs: remove" on public.set_logs;
create policy "set_logs: remove" on public.set_logs
  for delete to authenticated
  using (public.is_trainer() or client_id = public.my_client_id());

drop policy if exists "client_notes: trainer only" on public.client_notes;
create policy "client_notes: trainer only" on public.client_notes
  for all to authenticated
  using (public.is_trainer()) with check (public.is_trainer());

drop policy if exists "clients: read own or trainer" on public.clients;
create policy "clients: read own or trainer" on public.clients
  for select to authenticated
  using (public.is_trainer() or id = public.my_client_id());

drop policy if exists "clients: trainer writes" on public.clients;
create policy "clients: trainer writes" on public.clients
  for all to authenticated
  using (public.is_trainer()) with check (public.is_trainer());

-- Clients never see drafts.
drop policy if exists "workouts: read own or trainer" on public.workouts;
create policy "workouts: read own or trainer" on public.workouts
  for select to authenticated
  using (public.is_trainer() or (client_id = public.my_client_id() and not is_draft));

drop policy if exists "workouts: trainer writes" on public.workouts;
create policy "workouts: trainer writes" on public.workouts
  for all to authenticated
  using (public.is_trainer()) with check (public.is_trainer());

-- Clients can add their own workouts (e.g. an extra session with friends)
-- and log them. They're marked as the client's, never drafts, never part
-- of a program, and clients can only change or delete the ones they added.
drop policy if exists "workouts: client adds own" on public.workouts;
create policy "workouts: client adds own" on public.workouts
  for insert to authenticated
  with check (client_id = public.my_client_id() and added_by = 'client' and not is_draft and program_id is null);
drop policy if exists "workouts: client edits own" on public.workouts;
create policy "workouts: client edits own" on public.workouts
  for update to authenticated
  using (client_id = public.my_client_id() and added_by = 'client')
  with check (client_id = public.my_client_id() and added_by = 'client' and not is_draft and program_id is null);
drop policy if exists "workouts: client removes own" on public.workouts;
create policy "workouts: client removes own" on public.workouts
  for delete to authenticated
  using (client_id = public.my_client_id() and added_by = 'client');

drop policy if exists "messages: read own or trainer" on public.messages;
create policy "messages: read own or trainer" on public.messages
  for select to authenticated
  using (public.is_trainer() or client_id = public.my_client_id());

drop policy if exists "messages: send as yourself" on public.messages;
create policy "messages: send as yourself" on public.messages
  for insert to authenticated
  with check (
    (sender = 'trainer' and public.is_trainer())
    or (sender = 'client' and client_id = public.my_client_id())
  );

-- 5. Permissions ------------------------------------------------------
revoke all on public.trainers, public.clients, public.workouts, public.messages, public.client_notes,
  public.exercises, public.client_maxes, public.set_logs, public.workout_feedback, public.announcements,
  public.sessions, public.programs, public.excused_weeks, public.community_members, public.wins,
  public.win_reactions, public.client_health from anon, authenticated;
grant select, insert, update, delete on public.clients, public.workouts, public.client_notes,
  public.exercises, public.client_maxes to authenticated;
grant select, insert, delete on public.set_logs to authenticated;
grant select, insert, update, delete on public.workout_feedback to authenticated;
grant select, insert, update, delete on public.announcements to authenticated;
grant select, insert, update, delete on public.sessions to authenticated;
grant select, insert, update, delete on public.programs to authenticated;
grant select, insert, delete on public.excused_weeks to authenticated;
grant select, insert, delete on public.community_members, public.wins, public.win_reactions to authenticated;
grant select, insert, update, delete on public.client_health to authenticated;
revoke execute on function public.shares_wins(uuid) from public, anon;
grant execute on function public.shares_wins(uuid) to authenticated;

-- Team wins choice: every client is asked once, in the app ("You're in Team
-- wins!" with Sounds good / Leave me out). Nothing of theirs is shared until
-- they have seen that and are in community_members. 'out' means they said no,
-- so they aren't asked again (they can still join from Team wins).
create table if not exists public.community_choices (
  client_id  uuid primary key references public.clients (id) on delete cascade,
  choice     text not null check (choice in ('in', 'out')),
  decided_at timestamptz not null default now()
);
alter table public.community_choices enable row level security;
drop policy if exists "community_choices: read own or trainer" on public.community_choices;
create policy "community_choices: read own or trainer" on public.community_choices
  for select to authenticated
  using (public.is_trainer() or client_id = public.my_client_id());
drop policy if exists "community_choices: own insert" on public.community_choices;
create policy "community_choices: own insert" on public.community_choices
  for insert to authenticated
  with check (client_id = public.my_client_id());
drop policy if exists "community_choices: own update" on public.community_choices;
create policy "community_choices: own update" on public.community_choices
  for update to authenticated
  using (client_id = public.my_client_id())
  with check (client_id = public.my_client_id());
revoke all on public.community_choices from anon, authenticated;
grant select, insert, update on public.community_choices to authenticated;
revoke execute on function public.set_win_name() from public, anon, authenticated;
grant select, insert on public.messages to authenticated;

revoke execute on function public.schedule_program(uuid, int[], date) from public, anon;
grant execute on function public.schedule_program(uuid, int[], date) to authenticated;
revoke execute on function public.move_workout(uuid, date) from public, anon;
grant execute on function public.move_workout(uuid, date) to authenticated;
revoke execute on function public.set_workout_completed(uuid, boolean, date) from public, anon;
revoke execute on function public.cancel_session(uuid, text, text) from public, anon;
grant execute on function public.cancel_session(uuid, text, text) to authenticated;
grant execute on function public.set_workout_completed(uuid, boolean, date) to authenticated;
-- Signed-out visitors need no helper functions. The sign-up guard is a
-- trigger function and is never called directly.
revoke execute on function public.is_trainer() from public, anon;
revoke execute on function public.my_client_id() from public, anon;
revoke execute on function public.only_invited_signups() from public, anon, authenticated;
grant execute on function public.is_trainer(), public.my_client_id() to authenticated;

-- 6. Live chat ----------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
     ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end;
$$;

-- 7. Make yourself the trainer -------------------------------------------
-- FIRST TIME: change you@example.com to the email you will sign in with.
-- Re-running with the placeholder left in is safe: it is skipped.
do $$
declare
  trainer_email text := 'you@example.com';
begin
  if lower(trainer_email) = 'you@example.com' then
    raise notice 'Trainer email left as the placeholder, so no trainer was added.';
  else
    insert into public.trainers (email) values (lower(trainer_email)) on conflict do nothing;
  end if;
end;
$$;
