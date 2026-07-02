-- Historical import support.
--
-- Prior seasons of the club ran on Music League, which exports only each song's
-- *total* score per round — never the per-voter breakdown. We therefore cannot
-- reconstruct ballots/vote_allocations for that history. Instead we record the
-- per-song total directly on the submission, and mark the round as historical.
--
-- Score-based reads (leaderboard, results totals, analytics distribution /
-- timeline / "crowd favourite") fold `historical_points` in. Giver-based reads
-- (the points-flow matrix, "most generous", "biggest supporter") stay purely
-- allocation-driven, so they naturally exclude historical rounds — those rounds
-- have no ballots at all.

alter table public.submissions
  add column if not exists historical_points integer
    check (historical_points is null or historical_points >= 0);

alter table public.rounds
  add column if not exists is_historical boolean not null default false;

comment on column public.submissions.historical_points is
  'Total points this song received in an imported (Music League) round. NULL when '
  'no score was recorded; 0 is a genuine in-round shut-out. Live rounds leave this '
  'NULL and score via vote_allocations.';

comment on column public.rounds.is_historical is
  'True for rounds imported from prior Music League seasons. These have submissions '
  'with historical_points but no ballots/vote_allocations.';
