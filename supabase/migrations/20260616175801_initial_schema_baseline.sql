create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;

create schema if not exists private;

create type public.round_status as enum (
  'draft',
  'queued',
  'submissions_open',
  'listening_voting',
  'revealed',
  'archived'
);

create type public.email_event_type as enum (
  'round_opened',
  'submission_deadline_reminder',
  'voting_opened',
  'voting_deadline_reminder',
  'results_revealed'
);

create type public.email_event_status as enum (
  'queued',
  'sent',
  'failed'
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email extensions.citext not null unique,
  display_name text not null,
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.member_invites (
  email extensions.citext primary key,
  display_name text,
  is_admin boolean not null default false,
  invited_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.rounds (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  prompt text not null,
  status public.round_status not null default 'draft',
  submission_opens_at timestamptz not null,
  submission_closes_at timestamptz not null,
  voting_closes_at timestamptz not null,
  max_submissions_per_member integer not null default 3 check (max_submissions_per_member between 1 and 20),
  points_budget integer not null default 15 check (points_budget between 1 and 100),
  playlist_order_seed text not null default encode(gen_random_bytes(16), 'hex'),
  spotify_playlist_id text,
  spotify_playlist_url text,
  spotify_snapshot_id text,
  last_playlist_synced_at timestamptz,
  last_playlist_sync_error text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (submission_opens_at < submission_closes_at),
  check (submission_closes_at < voting_closes_at)
);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete cascade,
  position integer not null check (position > 0),
  spotify_track_id text not null,
  spotify_track_uri text not null,
  spotify_url text not null,
  track_name text not null,
  artist_names text not null,
  album_name text,
  artwork_url text,
  duration_ms integer not null check (duration_ms >= 0),
  playlist_position integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (round_id, spotify_track_id),
  unique (round_id, member_id, position)
);

create table public.ballots (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete cascade,
  submitted_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (round_id, member_id)
);

create table public.vote_allocations (
  id uuid primary key default gen_random_uuid(),
  ballot_id uuid not null references public.ballots(id) on delete cascade,
  submission_id uuid not null references public.submissions(id) on delete cascade,
  points integer not null check (points > 0),
  unique (ballot_id, submission_id)
);

create table public.spotify_connections (
  id uuid primary key default gen_random_uuid(),
  connected_by uuid references public.profiles(id) on delete set null,
  spotify_user_id text not null,
  display_name text,
  refresh_token_encrypted text not null,
  access_token_encrypted text,
  token_expires_at timestamptz,
  scopes text not null,
  is_active boolean not null default true,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index spotify_connections_single_active_idx
  on public.spotify_connections (is_active)
  where is_active;

create table public.email_events (
  id uuid primary key default gen_random_uuid(),
  round_id uuid references public.rounds(id) on delete cascade,
  recipient_member_id uuid references public.profiles(id) on delete set null,
  type public.email_event_type not null,
  status public.email_event_status not null default 'queued',
  provider_message_id text,
  error text,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.admin_audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_member_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

create trigger member_invites_set_updated_at
  before update on public.member_invites
  for each row execute function private.set_updated_at();

create trigger rounds_set_updated_at
  before update on public.rounds
  for each row execute function private.set_updated_at();

create trigger submissions_set_updated_at
  before update on public.submissions
  for each row execute function private.set_updated_at();

create trigger ballots_set_updated_at
  before update on public.ballots
  for each row execute function private.set_updated_at();

create trigger spotify_connections_set_updated_at
  before update on public.spotify_connections
  for each row execute function private.set_updated_at();

create or replace function private.is_admin(user_id uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select coalesce(
    (select p.is_admin from public.profiles p where p.id = user_id),
    false
  );
$$;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  user_email text;
  invite public.member_invites%rowtype;
begin
  user_email := coalesce(new.email, '');

  select *
    into invite
  from public.member_invites
  where email = user_email;

  if invite.email is null then
    raise exception 'This email is not on the Mixtape Club member list.';
  end if;

  insert into public.profiles (id, email, display_name, is_admin)
  values (
    new.id,
    user_email,
    coalesce(invite.display_name, nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(user_email, '@', 1), 'member'),
    invite.is_admin
  )
  on conflict (id) do update
    set email = excluded.email,
        display_name = excluded.display_name,
        is_admin = excluded.is_admin;

  update public.member_invites
     set accepted_at = coalesce(accepted_at, now())
   where email = user_email;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create or replace function private.validate_vote_allocation()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  ballot_round uuid;
  ballot_member uuid;
  submission_round uuid;
  submission_member uuid;
begin
  select b.round_id, b.member_id
    into ballot_round, ballot_member
  from public.ballots b
  where b.id = new.ballot_id;

  select s.round_id, s.member_id
    into submission_round, submission_member
  from public.submissions s
  where s.id = new.submission_id;

  if ballot_round is null or submission_round is null or ballot_round <> submission_round then
    raise exception 'Vote allocation must target a submission in the ballot round.';
  end if;

  if ballot_member = submission_member then
    raise exception 'Members cannot vote for their own submissions.';
  end if;

  return new;
end;
$$;

create trigger vote_allocations_validate
  before insert or update on public.vote_allocations
  for each row execute function private.validate_vote_allocation();

alter table public.profiles enable row level security;
alter table public.member_invites enable row level security;
alter table public.rounds enable row level security;
alter table public.submissions enable row level security;
alter table public.ballots enable row level security;
alter table public.vote_allocations enable row level security;
alter table public.spotify_connections enable row level security;
alter table public.email_events enable row level security;
alter table public.admin_audit_events enable row level security;

create policy "Members can read profiles"
  on public.profiles for select
  to authenticated
  using (true);

create policy "Admins can insert profiles"
  on public.profiles for insert
  to authenticated
  with check (private.is_admin((select auth.uid())));

create policy "Admins can update profiles"
  on public.profiles for update
  to authenticated
  using (private.is_admin((select auth.uid())))
  with check (private.is_admin((select auth.uid())));

create policy "Admins can delete profiles"
  on public.profiles for delete
  to authenticated
  using (private.is_admin((select auth.uid())));

create policy "Admins can manage member invites"
  on public.member_invites for all
  to authenticated
  using (private.is_admin((select auth.uid())))
  with check (private.is_admin((select auth.uid())));

create policy "Members can read rounds"
  on public.rounds for select
  to authenticated
  using (true);

create policy "Admins can insert rounds"
  on public.rounds for insert
  to authenticated
  with check (private.is_admin((select auth.uid())));

create policy "Admins can update rounds"
  on public.rounds for update
  to authenticated
  using (private.is_admin((select auth.uid())))
  with check (private.is_admin((select auth.uid())));

create policy "Members can read permitted submissions"
  on public.submissions for select
  to authenticated
  using (
    member_id = (select auth.uid())
    or private.is_admin((select auth.uid()))
    or exists (
      select 1 from public.rounds r
      where r.id = round_id and r.status in ('revealed', 'archived')
    )
  );

create policy "Members can insert own submissions during submissions"
  on public.submissions for insert
  to authenticated
  with check (
    (member_id = (select auth.uid()) or private.is_admin((select auth.uid())))
    and exists (
      select 1 from public.rounds r
      where r.id = round_id and r.status = 'submissions_open'
    )
  );

create policy "Members can update own submissions during submissions"
  on public.submissions for update
  to authenticated
  using (
    (member_id = (select auth.uid()) or private.is_admin((select auth.uid())))
    and exists (
      select 1 from public.rounds r
      where r.id = round_id and r.status = 'submissions_open'
    )
  )
  with check (
    (member_id = (select auth.uid()) or private.is_admin((select auth.uid())))
    and exists (
      select 1 from public.rounds r
      where r.id = round_id and r.status = 'submissions_open'
    )
  );

create policy "Members can delete own submissions during submissions"
  on public.submissions for delete
  to authenticated
  using (
    (member_id = (select auth.uid()) or private.is_admin((select auth.uid())))
    and exists (
      select 1 from public.rounds r
      where r.id = round_id and r.status = 'submissions_open'
    )
  );

create policy "Members can read permitted ballots"
  on public.ballots for select
  to authenticated
  using (
    member_id = (select auth.uid())
    or private.is_admin((select auth.uid()))
    or exists (
      select 1 from public.rounds r
      where r.id = round_id and r.status in ('revealed', 'archived')
    )
  );

create policy "Members can insert own ballots during voting"
  on public.ballots for insert
  to authenticated
  with check (
    (member_id = (select auth.uid()) or private.is_admin((select auth.uid())))
    and exists (
      select 1 from public.rounds r
      where r.id = round_id and r.status = 'listening_voting'
    )
  );

create policy "Members can update own ballots during voting"
  on public.ballots for update
  to authenticated
  using (
    (member_id = (select auth.uid()) or private.is_admin((select auth.uid())))
    and exists (
      select 1 from public.rounds r
      where r.id = round_id and r.status = 'listening_voting'
    )
  )
  with check (
    (member_id = (select auth.uid()) or private.is_admin((select auth.uid())))
    and exists (
      select 1 from public.rounds r
      where r.id = round_id and r.status = 'listening_voting'
    )
  );

create policy "Members can delete own ballots during voting"
  on public.ballots for delete
  to authenticated
  using (
    (member_id = (select auth.uid()) or private.is_admin((select auth.uid())))
    and exists (
      select 1 from public.rounds r
      where r.id = round_id and r.status = 'listening_voting'
    )
  );

create policy "Members can read permitted vote allocations"
  on public.vote_allocations for select
  to authenticated
  using (
    exists (
      select 1
      from public.ballots b
      join public.rounds r on r.id = b.round_id
      where b.id = ballot_id
        and (
          b.member_id = (select auth.uid())
          or private.is_admin((select auth.uid()))
          or r.status in ('revealed', 'archived')
        )
    )
  );

create policy "Members can insert own vote allocations during voting"
  on public.vote_allocations for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.ballots b
      join public.rounds r on r.id = b.round_id
      where b.id = ballot_id
        and b.member_id = (select auth.uid())
        and r.status = 'listening_voting'
    )
  );

create policy "Members can update own vote allocations during voting"
  on public.vote_allocations for update
  to authenticated
  using (
    exists (
      select 1
      from public.ballots b
      join public.rounds r on r.id = b.round_id
      where b.id = ballot_id
        and (b.member_id = (select auth.uid()) or private.is_admin((select auth.uid())))
        and r.status = 'listening_voting'
    )
  )
  with check (
    exists (
      select 1
      from public.ballots b
      join public.rounds r on r.id = b.round_id
      where b.id = ballot_id
        and (b.member_id = (select auth.uid()) or private.is_admin((select auth.uid())))
        and r.status = 'listening_voting'
    )
  );

create policy "Members can delete own vote allocations during voting"
  on public.vote_allocations for delete
  to authenticated
  using (
    exists (
      select 1
      from public.ballots b
      join public.rounds r on r.id = b.round_id
      where b.id = ballot_id
        and (b.member_id = (select auth.uid()) or private.is_admin((select auth.uid())))
        and r.status = 'listening_voting'
    )
  );

create policy "Admins can manage spotify connections"
  on public.spotify_connections for all
  to authenticated
  using (private.is_admin((select auth.uid())))
  with check (private.is_admin((select auth.uid())));

create policy "Admins can manage email events"
  on public.email_events for all
  to authenticated
  using (private.is_admin((select auth.uid())))
  with check (private.is_admin((select auth.uid())));

create policy "Admins can read audit events"
  on public.admin_audit_events for select
  to authenticated
  using (private.is_admin((select auth.uid())));

create policy "Admins can insert audit events"
  on public.admin_audit_events for insert
  to authenticated
  with check (private.is_admin((select auth.uid())));

create index rounds_status_dates_idx on public.rounds (status, submission_opens_at, submission_closes_at, voting_closes_at);
create index rounds_created_by_idx on public.rounds (created_by);
create index member_invites_invited_by_idx on public.member_invites (invited_by);
create index submissions_round_member_idx on public.submissions (round_id, member_id);
create index submissions_member_id_idx on public.submissions (member_id);
create index submissions_round_playlist_idx on public.submissions (round_id, playlist_position);
create index ballots_round_member_idx on public.ballots (round_id, member_id);
create index ballots_member_id_idx on public.ballots (member_id);
create index vote_allocations_submission_idx on public.vote_allocations (submission_id);
create index spotify_connections_connected_by_idx on public.spotify_connections (connected_by);
create index email_events_recipient_member_id_idx on public.email_events (recipient_member_id);
create index email_events_round_type_idx on public.email_events (round_id, type, status);
create index admin_audit_events_actor_member_id_idx on public.admin_audit_events (actor_member_id);

insert into public.member_invites (email, display_name, is_admin)
values ('admin@example.com', 'Admin', true)
on conflict (email) do update
  set display_name = excluded.display_name,
      is_admin = excluded.is_admin;
