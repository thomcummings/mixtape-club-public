-- Submissions can now be saved as an in-progress draft (confirmed_at IS NULL)
-- before being finalized. A non-null confirmed_at marks the row as counted
-- toward the playlist, voting eligibility, results, and round auto-advance.
alter table public.submissions
  add column if not exists confirmed_at timestamptz;

-- Existing submissions predate the draft flow, so treat them as already confirmed.
update public.submissions
  set confirmed_at = created_at
  where confirmed_at is null;
