-- Results and the season leaderboard look up vote allocations by ballot
-- (`vote_allocations.ballot_id in (...)`). Only `submission_id` was indexed, so
-- those lookups fell back to sequential scans. Add the matching ballot index.
create index if not exists vote_allocations_ballot_idx
  on public.vote_allocations (ballot_id);
