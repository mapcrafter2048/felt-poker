# Felt

A shared chip tracker for 2–10 people playing no-limit Texas Hold’em with one physical deck. Host a fixed-blind game or a tournament, share the room link, and let each player bet from their browser. The host confirms the physical deals and the winners at showdown.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. Use separate browser profiles or private windows to test different players. To test with a phone on the same Wi-Fi, run `npm run dev -- --hostname 0.0.0.0` and join using the laptop’s LAN address and port 3000. Local development stores rooms in `.felt/rooms.sqlite` by default.

## Deploy on the free tiers

Use [Vercel Hobby](https://vercel.com/docs/plans/hobby) for a personal, noncommercial project and [Neon Free](https://neon.com/pricing) for durable Postgres storage.

1. Create a Neon Free project. Choose a database region near the Vercel function region and copy the **pooled** connection string.
2. Copy `.env.example` to `.env.local` and set `DATABASE_URL` to that connection string. Keep the file private.
3. Run `npm ci` and `npm run db:migrate`. The migration creates the room table and can be run again safely.
4. Import the project into Vercel under a Hobby account, select the Next.js framework and Node.js 24, and set `DATABASE_URL` in Production. For previews, use a separate Neon database or branch and run the migration there too.
5. Deploy from the dashboard or use `npx vercel --prod` from this directory once it is linked. Open the included `.vercel.app` address on two devices, create a room, and use **Copy invite**. Verify that a bet appears on both devices, reload one device, and check that the stack and current turn persist.

The homepage and rules page are static. Foreground rooms poll every two seconds during a hand and every five seconds in the lobby. Polling pauses in hidden tabs, backs off on failures, and checks only the seat and room version when nothing has changed. A five-player, three-hour session with every tab visible during live hands is about 27,000 polling requests, plus actions and page loads. Check Vercel usage and Neon compute/storage limits for your actual traffic. Neon can suspend idle compute, so the first room request after inactivity can take longer. The app uses no paid service, scheduled job, or custom domain.

## Verify

```sh
npm test
npm run typecheck
npm run build
```

Run the browser check against a locally running server using `npm run test:browser` after `npx playwright install chromium`. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to use an existing Chromium installation. Set `FELT_BASE_URL` to test another running instance. For a local smoke test of the production build without a database account, run `POKER_LOCAL_DB=1 npm start`. Vercel requires `DATABASE_URL`; room data is stored in Postgres and survives application redeployments.

Each player should keep their private recovery code. Recovering a seat on another device replaces its previous session. The invite code is for joining a room.
