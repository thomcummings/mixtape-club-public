# Mixtape Club PRD

## Summary

Mixtape Club is a private music-league app for one small friend group. Members submit tracks to themed rounds, listen through a generated Spotify playlist, allocate a configurable budget of points, then see round results, submitter reveals, individual ballots, and an ongoing season leaderboard.

The product is intentionally not a general-purpose platform. It should optimise for a small trusted group, low admin burden, and a satisfying weekly social ritual.

## Goals

- Let admins create and manage themed music rounds.
- Let members sign in by email magic link.
- Let members submit a configurable number of Spotify tracks per round.
- Keep submissions anonymous during listening and voting.
- Generate a Spotify playlist for each round using one connected Spotify account.
- Let members allocate a configurable points budget across eligible tracks.
- Prevent members from voting for their own submissions.
- Reveal submitters, totals, and individual voter allocations after the round closes.
- Maintain round results and a cumulative season leaderboard.
- Send useful email notifications for round lifecycle events.

## Non-Goals For V1

- Public leagues or multi-tenant platform features.
- In-app Spotify playback.
- Comments or discussion threads.
- Payments, subscriptions, moderation tooling, or public discovery.
- Per-member Spotify OAuth.
- Native mobile apps.

## Users And Roles

- Member: can view rounds, submit tracks, listen via Spotify playlist links, vote, and view revealed results.
- Admin: can do everything a member can, plus manage members, admin status, rounds, settings, phase overrides, and Spotify playlist sync.

Multiple members may be admins.

## Core Decisions

- Stack: Next.js, Supabase, Vercel.
- Supabase: create a new project for Mixtape Club.
- Auth: Supabase email magic-link login.
- Music provider: Spotify Web API.
- Spotify integration model: one server-side connected Spotify account, initially the user's personal Premium account.
- Playlist privacy: private playlist by default, with the Spotify link visible only to logged-in members.
- Submission flow: Spotify search only for v1.
- Tracks per member per round: configurable by admin.
- Voting style: configurable points budget.
- Points distribution: members may give all points to one eligible track if they want.
- Self-voting: disallowed.
- Ballot reveal: individual voter allocations are shown after results reveal.
- Comments: out of scope for v1.
- Notifications: Resend for lifecycle emails; Supabase handles auth emails.

## Spotify Architecture

Mixtape Club should avoid member-level Spotify OAuth. Instead:

- An admin connects one Spotify account through an admin-only OAuth flow.
- The backend stores encrypted Spotify refresh-token material server-side only.
- Members search Spotify tracks through server API routes.
- Track submissions store Spotify track IDs/URIs plus snapshot metadata.
- When submissions close, the backend creates a private Spotify playlist for the round.
- The backend adds submitted track URIs to the playlist in a stored random order.
- Admins can manually trigger "sync playlist" to create, repair, or update the playlist.

Spotify constraints to respect:

- Creating playlists requires OAuth with `playlist-modify-private` and/or `playlist-modify-public`.
- Adding playlist items uses `POST /playlists/{playlist_id}/items`.
- Add up to 100 items per request.
- New Spotify Development Mode apps require the owner to have Premium and have low app-user limits; this is acceptable because only one Spotify account authorizes the app.

Optional later improvement: use a dedicated Spotify account on the user's Family plan. Spotify Family supports separate Premium accounts under one roof, so this may keep Mixtape Club playlists separate from the user's personal account.

## Round Lifecycle

Rounds have phases:

- Draft: admin is configuring the round.
- Submissions Open: members can submit/edit/delete their tracks.
- Listening/Voting: submissions are locked, playlist is generated, members can vote.
- Revealed: voting is locked; results, submitters, and individual ballots are visible.
- Archived: historical state, no changes except admin correction.

Dates drive automatic phase transitions:

- Submission open time.
- Submission close time.
- Voting close time.

Admins can override phase manually at any time. Manual changes should be logged.

## Admin Features

Admin dashboard must support:

- Create/edit rounds.
- Configure round prompt/question/theme.
- Configure submission open/close and voting close dates.
- Configure max tracks per member for the round.
- Configure voting points budget for the round.
- Manage members.
- Toggle member admin status.
- View submission completion status without revealing tracks during anonymous phases unless necessary.
- Trigger playlist creation/sync.
- Force phase changes.
- Resend round notification emails.
- View basic integration health, including Spotify connection status and last sync error.

## Member Features

Member home:

- Current round status.
- Required action: submit, listen/vote, or view results.
- Links to active and past rounds.
- Season leaderboard snapshot.

Round page:

- Prompt/theme and key dates.
- Submission form while submissions are open.
- Track search powered by Spotify.
- Current user's submitted tracks, editable until close.
- Spotify playlist link during listening/voting.
- Voting interface during voting phase.
- Results after reveal.

## Submission Rules

- Each member may submit up to `round.max_submissions_per_member` tracks.
- Submissions are editable until submissions close.
- Duplicate track handling:
  - Exact same Spotify track ID may not be submitted twice in the same round.
  - If duplicate prevention blocks a member, show a clear error.
- Store both Spotify ID/URI and display metadata at submission time:
  - track title
  - artist names
  - album name
  - artwork URL
  - duration
  - Spotify URL

## Voting Rules

- Each member receives `round.points_budget` points.
- A member may allocate any number of points to any eligible track, including all points to one track.
- A member cannot allocate points to their own submissions.
- A submitted ballot must allocate exactly the configured points budget.
- Ballots are editable until voting closes.
- After reveal, show:
  - total points per track
  - submitter for each track
  - each voter allocation per track
  - per-round member totals
  - season leaderboard totals

## Email Notifications

Use Resend for app lifecycle emails:

- New round opened for submissions.
- Submission deadline reminder.
- Voting opened / playlist ready.
- Voting deadline reminder.
- Results revealed.

Email sending should be server-side. Admins should be able to resend key notifications for a round.

## Data Model Draft

Core tables:

- `profiles`
  - `id` uuid primary key, references `auth.users`
  - `email`
  - `display_name`
  - `is_admin`
  - `created_at`

- `rounds`
  - `id`
  - `title`
  - `prompt`
  - `status`
  - `submission_opens_at`
  - `submission_closes_at`
  - `voting_closes_at`
  - `max_submissions_per_member`
  - `points_budget`
  - `playlist_order_seed`
  - `spotify_playlist_id`
  - `spotify_playlist_url`
  - `spotify_snapshot_id`
  - `last_playlist_synced_at`
  - `last_playlist_sync_error`
  - `created_by`
  - `created_at`
  - `updated_at`

- `submissions`
  - `id`
  - `round_id`
  - `member_id`
  - `position`
  - `spotify_track_id`
  - `spotify_track_uri`
  - `spotify_url`
  - `track_name`
  - `artist_names`
  - `album_name`
  - `artwork_url`
  - `duration_ms`
  - `playlist_position`
  - `created_at`
  - `updated_at`

- `ballots`
  - `id`
  - `round_id`
  - `member_id`
  - `submitted_at`
  - `updated_at`

- `vote_allocations`
  - `id`
  - `ballot_id`
  - `submission_id`
  - `points`

- `spotify_connections`
  - `id`
  - `connected_by`
  - `spotify_user_id`
  - `display_name`
  - encrypted token fields or references
  - `scopes`
  - `connected_at`
  - `updated_at`

- `email_events`
  - `id`
  - `round_id`
  - `recipient_member_id`
  - `type`
  - `status`
  - `provider_message_id`
  - `error`
  - `sent_at`

- `admin_audit_events`
  - `id`
  - `actor_member_id`
  - `action`
  - `entity_type`
  - `entity_id`
  - `metadata`
  - `created_at`

## Security And Access Control

- Enable RLS on all public tables.
- Members can only read member-facing round data.
- During anonymous phases, member-facing queries must not expose submission `member_id`.
- Admin-only data access must be enforced server-side and with RLS where practical.
- Spotify tokens and Resend keys must never be exposed to the browser.
- Supabase service role key must only be used in server-only contexts.
- Use `TO authenticated` plus ownership/admin predicates in RLS policies.
- Avoid authorization decisions based on user-editable metadata.

## Key Screens

- Auth screen: email magic-link entry.
- Home dashboard: active round, next action, leaderboard.
- Round detail: prompt, status, submissions, playlist link, voting, results.
- Submit track flow: Spotify search, selected tracks, edit/remove.
- Voting flow: point allocation controls, remaining budget, submit/update ballot.
- Results: ranked tracks, submitters, totals, individual ballots, leaderboard.
- Admin dashboard: rounds, members, settings, Spotify connection.
- Admin round editor: timing, prompt, submission count, point budget, phase controls, playlist sync.

## Acceptance Criteria

- A new member can sign in with email magic link and see the current round.
- An admin can create a round with 5 submissions per member and 15 voting points.
- A member can search Spotify and submit up to the round limit.
- Duplicate Spotify track IDs are rejected within a round.
- Non-admin members cannot see submitters before reveal.
- When submissions close, an admin can sync a private Spotify playlist containing all submitted tracks in stored random order.
- A member can allocate exactly 15 points across eligible tracks and cannot vote for their own submissions.
- A member can put all 15 points on a single eligible track.
- Voting results reveal totals, submitters, and individual voter allocations.
- The season leaderboard updates from revealed rounds.
- Admins can manually override a round phase.
- Emails can be sent for round open, voting open, deadline reminders, and results reveal.

## Suggested Build Milestones

1. Project scaffold: Next.js app, Supabase client/server setup, auth, base layout.
2. Database: schema, RLS, seed admin/member data, core round/submission/voting queries.
3. Admin basics: member management and round CRUD.
4. Member round flow: dashboard, submission flow, phase-aware round page.
5. Spotify: admin connection, track search, playlist create/sync.
6. Voting: points-budget ballot UI and validation.
7. Results: reveal logic, individual ballots, season leaderboard.
8. Email: Resend integration and admin resend actions.
9. Hardening: advisors, tests, edge cases, deployment config.

## Open Implementation Notes

- New Supabase project creation may require manual creation if the connector does not expose project creation.
- Resend MCP/tools can be added later; implementation can still use environment variables and API calls.
- Spotify app setup requires a redirect URI for local and deployed environments.
- Playlist syncing should be idempotent: rerunning sync should repair playlist contents/order rather than creating duplicates.
