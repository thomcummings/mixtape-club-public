-- Atomic ballot submission.
--
-- Previously the application upserted the ballot, deleted its vote allocations,
-- and re-inserted them as three separate statements. A failure between the
-- delete and the insert left a finalized ballot with zero allocations. This
-- function performs all of that inside a single transaction, and takes a row
-- lock on the round so concurrent submissions for the same round serialize and
-- the round status is re-checked under lock.
create or replace function public.submit_ballot(
  p_round_id uuid,
  p_member_id uuid,
  p_allocations jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.round_status;
  v_ballot_id uuid;
begin
  select status
    into v_status
  from public.rounds
  where id = p_round_id
  for update;

  if v_status is null then
    raise exception 'Round not found.';
  end if;

  if v_status <> 'listening_voting' then
    raise exception 'Voting is closed.';
  end if;

  insert into public.ballots (round_id, member_id, submitted_at)
  values (p_round_id, p_member_id, now())
  on conflict (round_id, member_id)
  do update set submitted_at = now()
  returning id into v_ballot_id;

  delete from public.vote_allocations where ballot_id = v_ballot_id;

  insert into public.vote_allocations (ballot_id, submission_id, points)
  select
    v_ballot_id,
    (allocation ->> 'submission_id')::uuid,
    (allocation ->> 'points')::integer
  from jsonb_array_elements(coalesce(p_allocations, '[]'::jsonb)) as allocation;

  return v_ballot_id;
end;
$$;

grant execute on function public.submit_ballot(uuid, uuid, jsonb) to service_role;
