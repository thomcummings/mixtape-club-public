# Mixtape Club

A self-hosted music league for a small group of friends. Members sign in with a
magic link, submit Spotify tracks to themed rounds, listen through a generated
playlist, spend a fixed budget of points on their favourites, and watch a
cumulative season leaderboard build up as each round is revealed.

It is intentionally small and private: one trusted group, one connected Spotify
account, low admin overhead, and a satisfying weekly ritual. It is **not** a
multi-tenant SaaS — if you want to run it, you fork it and host your own.

## How it works

Each round moves through a fixed lifecycle, controlled by an admin:

1. **Queued** – the round exists but isn't open yet.
2. **Submissions open** – members submit a configurable number of Spotify
   tracks. Submissions stay anonymous.
3. **Listening & voting** – submissions close, a Spotify playlist is generated,
   and members allocate a points budget across tracks they didn't submit.
4. **Revealed** – submitters, per-track totals, and individual ballots are shown,
   and the season leaderboard updates.
5. **Archived** – the round is finished and kept for history.

There are two roles: **members** (submit, listen, vote, view results) and
**admins** (everything members can do, plus manage members, create and advance
rounds, connect Spotify, sync playlists, and send emails). Multiple people can
be admins.

## Tech stack

- **Next.js** (App Router) — pinned to the version in `package.json`
- **Supabase** — Postgres (with Row Level Security) and email magic-link auth
- **Spotify Web API** — track search and playlist publishing
- **Resend** — round lifecycle emails (optional)
- **Vercel** — hosting and a daily cron for reminders (optional)

## Prerequisites

Before you start, you'll need:

- **Node.js 20+** and npm
- A **Supabase** project (free tier is fine) — for the database and auth
- A **Spotify Developer** app — for track search and playlists
- *(Optional)* a **Resend** account and a verified sending domain — for emails
- *(Optional)* a **Vercel** account — for deployment and the reminder cron

## Quick start

```bash
git clone <your-fork-url> mixtape-club
cd mixtape-club
npm install
cp .env.example .env.local     # then fill it in (see below)
npm run dev
```

Open <http://127.0.0.1:3000>. Use `127.0.0.1` rather than `localhost` — Spotify
OAuth requires a loopback redirect URI, and the two are not interchangeable to
Spotify.

You won't be able to sign in until you've set up Supabase and seeded an admin
(next section).

## Setup

### 1. Supabase (database + auth)

1. Create a project at [supabase.com](https://supabase.com).
2. From **Project Settings → API**, copy:
   - the **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - the **publishable / anon key** → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - the **secret / service-role key** → `SUPABASE_SECRET_KEY` (server-only —
     never expose this to the browser)
3. Apply the migrations in `supabase/migrations/`, in filename order. The
   easiest way is the [Supabase CLI](https://supabase.com/docs/guides/cli):

   ```bash
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```

   Or paste each migration into the Supabase SQL editor and run them in order.
4. **Set your first admin.** The baseline migration seeds `admin@example.com`
   as the initial admin invite. Either edit that seed in
   `supabase/migrations/20260616175801_initial_schema_baseline.sql` **before**
   applying it, or update the row afterwards:

   ```sql
   update public.member_invites
     set email = 'you@example.com'
     where email = 'admin@example.com';
   ```

   You then sign in with that email via magic link.

### 2. Spotify (search + playlists)

1. Create an app in the
   [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Copy the **Client ID** → `SPOTIFY_CLIENT_ID` and **Client Secret** →
   `SPOTIFY_CLIENT_SECRET`.
3. Add these **Redirect URIs** to the app:
   - local: `http://127.0.0.1:3000/api/spotify/callback`
   - production: `https://your-domain.example.com/api/spotify/callback`
4. The app requests these scopes: `playlist-modify-private`, `user-read-private`.
5. Set `SPOTIFY_MARKET` to your country code (`GB` by default) so search returns
   tracks that are playable in your region.

One admin connects a single Spotify account (from the Admin page). All round
playlists are created in that account.

### 3. App secrets

Generate two random secrets:

```bash
openssl rand -base64 32   # APP_SECRET_KEY  — encrypts stored Spotify tokens
openssl rand -base64 32   # CRON_SECRET     — protects /api/cron/notifications
```

### 4. Email (optional)

Emails are sent through [Resend](https://resend.com). Without
`RESEND_API_KEY`, the app still runs — email attempts are just recorded as
failed events instead of being sent.

- `RESEND_API_KEY` — your Resend API key
- `RESEND_FROM` — a sender on a domain you've verified in Resend, e.g.
  `Mixtape Club <mixtape-club@example.com>`

### 5. Auth redirect URLs

In **Supabase → Authentication → URL Configuration**, set:

- **Site URL** (local): `http://127.0.0.1:3000`
- **Site URL** (production): your deployed URL
- **Redirect URLs**: `http://localhost:3000/auth/callback`,
  `http://127.0.0.1:3000/auth/callback`, and
  `https://your-domain.example.com/auth/callback`

### Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | yes | Supabase publishable / anon key |
| `SUPABASE_SECRET_KEY` | yes | Supabase secret / service-role key (server-only) |
| `NEXT_PUBLIC_APP_URL` | yes | Base URL of the app (`http://127.0.0.1:3000` locally) |
| `APP_SECRET_KEY` | yes | 32+ byte secret used to encrypt stored Spotify tokens |
| `SPOTIFY_CLIENT_ID` | yes | Spotify app client ID |
| `SPOTIFY_CLIENT_SECRET` | yes | Spotify app client secret |
| `SPOTIFY_REDIRECT_URI` | yes | Spotify OAuth callback URL |
| `SPOTIFY_MARKET` | no | ISO country code for search (default `GB`) |
| `RESEND_API_KEY` | no | Enables outbound email |
| `RESEND_FROM` | no | Verified sender for lifecycle emails |
| `CRON_SECRET` | yes* | Shared secret for the reminder cron endpoint |

\* Required if you use the reminder cron (recommended in production).

## Running locally

```bash
npm run dev
```

Then, as the seeded admin:

1. Sign in with your admin email (magic link).
2. In **Admin**, add the member emails allowed to join.
3. Connect Spotify.
4. Create a round, open submissions, then advance it through
   listening/voting and reveal.
5. Sync the round's playlist once submissions are in.
6. Send lifecycle emails manually, or let the daily cron send reminders.

Members then sign in with their invited email and take part.

## Deployment (Vercel)

The app deploys cleanly to Vercel as a standard Next.js project.

1. Import the repo in Vercel.
2. Add all the environment variables above, using production values for the
   host-dependent ones:

   ```bash
   NEXT_PUBLIC_APP_URL=https://your-domain.example.com
   SPOTIFY_REDIRECT_URI=https://your-domain.example.com/api/spotify/callback
   RESEND_FROM="Mixtape Club <mixtape-club@example.com>"
   ```

3. `vercel.json` defines a daily cron that hits `/api/cron/notifications` at
   09:00 to send 24-hour reminders. Vercel authorizes cron requests
   automatically; the endpoint additionally checks `CRON_SECRET`.

## Importing historical data (optional)

If you're migrating an existing music league (e.g. exported from Music League),
`scripts/import-history.ts` can backfill past rounds as archived, score-only
history.

1. Copy `scripts/history-data.example.json` to `scripts/history-data.json` and
   fill it with your rounds (the example shows the expected shape). This file is
   gitignored so your data stays private.
2. Map each submitter label to a member in the `MEMBERS` config at the top of
   `scripts/import-history.ts` (emails and names are overridable by env vars).
3. Run it:

   ```bash
   npm run import:history -- --dry-run   # resolve everything, write nothing
   npm run import:history -- --reset     # for real (idempotent; clears prior history first)
   ```

Music League only exports each song's total score per round, not per-voter
ballots, so imported rounds carry totals only and are excluded from
giver/flow analytics.

## Project structure

```
src/
  app/            Next.js routes (pages, API routes, auth callbacks)
  components/     UI components
  emails/         React Email templates for lifecycle emails
  lib/            Domain logic, Supabase/Spotify clients, analytics, helpers
supabase/
  migrations/     SQL schema, applied in filename order
scripts/
  import-history.ts   Optional historical-data importer
```

## Development

```bash
npm run lint         # ESLint
npx tsc --noEmit     # type-check
npm test             # unit tests (vitest)
npm run build        # production build
```

## License

No license is included yet. If you plan to share your fork publicly, add a
`LICENSE` file (for example MIT) so others know how they may use it.
