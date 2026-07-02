# Mixtape Club

Mixtape Club is a private weekly song submission and voting app. Members sign in with Supabase magic links, submit Spotify tracks, vote with a fixed points budget, and see cumulative season standings after each round is revealed.

## Stack

- Next.js App Router
- Supabase Auth and Postgres with RLS
- Spotify Web API for search and playlist publishing
- Resend for lifecycle emails
- Vercel deployment and daily cron reminders

## Local Setup

Install dependencies:

```bash
npm install
```

Create `.env.local` from `.env.example` and fill in the server-side secrets:

```bash
cp .env.example .env.local
```

Required values:

- `NEXT_PUBLIC_SUPABASE_URL`: your Supabase project URL, e.g. `https://your-project.supabase.co`.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: your Supabase publishable (anon) key.
- `SUPABASE_SECRET_KEY`: Supabase server-side secret key. Keep this out of the browser.
- `NEXT_PUBLIC_APP_URL`: `http://127.0.0.1:3000` locally for Spotify testing, production URL on Vercel.
- `APP_SECRET_KEY`: generate a random 32+ byte secret used to encrypt Spotify tokens.
- `SPOTIFY_CLIENT_ID`: your Spotify app client ID.
- `SPOTIFY_CLIENT_SECRET`: Spotify app client secret.
- `SPOTIFY_REDIRECT_URI`: `http://127.0.0.1:3000/api/spotify/callback` locally.
- `SPOTIFY_MARKET`: `GB` by default.
- `RESEND_API_KEY`: required to send email. Without it, email attempts are logged as failed events.
- `RESEND_FROM`: e.g. `Mixtape Club <mixtape-club@example.com>` once the domain is verified in Resend.
- `CRON_SECRET`: generate a random shared secret for `/api/cron/notifications`.

Generate local secrets with:

```bash
openssl rand -base64 32
```

Run the app:

```bash
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000) when testing Spotify locally.

## Database

The schema source of truth is `supabase/migrations/20260616175801_initial_schema_baseline.sql`.

Create a Supabase project and apply the migrations in `supabase/migrations/` in order (for example with the Supabase CLI, `supabase db push`). The baseline migration seeds `admin@example.com` as the first admin invite — change that seed to your own admin email before applying it. RLS is enabled on all app tables.

## Auth And Redirect URLs

Configure Supabase Auth with:

- Site URL, local: `http://127.0.0.1:3000`
- Site URL, production: your production URL
- Redirect URL, local: `http://localhost:3000/auth/callback`
- Redirect URL, local Spotify testing: `http://127.0.0.1:3000/auth/callback`
- Redirect URL, production: `https://your-domain.example.com/auth/callback`

Configure the Spotify app with:

- Redirect URI, local: `http://127.0.0.1:3000/api/spotify/callback`
- Redirect URI, production: `https://your-domain.example.com/api/spotify/callback`

Spotify scopes used by the app:

- `playlist-modify-private`
- `user-read-private`

## Deployment

Deploys cleanly to Vercel as a Next.js project.

Set the production env vars in Vercel before deploying. Use production-specific values for the host-dependent ones, for example:

```bash
NEXT_PUBLIC_APP_URL=https://your-domain.example.com
SPOTIFY_REDIRECT_URI=https://your-domain.example.com/api/spotify/callback
RESEND_FROM="Mixtape Club <mixtape-club@example.com>"
```

The app includes a Vercel cron in `vercel.json`:

```json
{
  "crons": [
    {
      "path": "/api/cron/notifications",
      "schedule": "0 9 * * *"
    }
  ]
}
```

## Admin Flow

1. Sign in as the seeded admin (`admin@example.com`, or whatever you changed the seed to).
2. Add the limited member email list in Admin.
3. Connect Spotify from Admin.
4. Create a round, open submissions, then move the round through listening/voting and reveal.
5. Sync the round playlist after submissions are in.
6. Send lifecycle emails from Admin or let the daily cron send 24-hour reminders.

## Verification

```bash
npm run lint
npx tsc --noEmit
npm run build
```
