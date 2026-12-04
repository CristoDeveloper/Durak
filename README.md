# Eclipsar Play

Eclipsar Play is a browser arcade. Durak, its first game, supports Classic Podkidnoy and Transfer Perevodnoy for 2–6 players. Play locally against four levels of bots, learn through nine playable lessons, or create an online table. In Durak, Settings offers Normal, Fast or Instant animations and optional game hints.

## Run locally

Use Node.js 24.

```sh
npm install
npm run dev
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Guest bot games and tutorials run locally in the browser. The online API requires the environment variables listed in `.env.example`.

## Online environment

Create a Supabase project and apply `supabase/migrations/20261204190000_durak.sql` as the database owner. Keep its `durak` schema outside the exposed schemas list. Generate a 32-byte cryptographic secret, place it in `DURAK_BRIDGE_SECRET` on Vercel and store its SHA-256 digest in the one-row table `durak.config` under `bridge_hash`. Pass the digest to PostgreSQL as a bytea value. Configure `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` and deploy the repository as a Next.js project.

To run the online browser test with two independent sessions against a configured deployment, set `DURAK_E2E_URL` and `DURAK_E2E_ONLINE=1`. The test creates two accounts and an unranked match in the target database. Use a test database for continuous runs.

## Architecture

- `lib/game.ts` implements a deterministic state machine. Deck generation happens outside the reducer. Actions are derived from legal options and matched before mutation. The reference rule sets are [Classic](https://www.pagat.com/beating/podkidnoy_durak.html) and [Transfer](https://www.pagat.com/beating/perevodnoy_durak.html). Tables are free-for-all and use one-at-a-time throw-ins. Rematches change the dealer to the previous Durak.
- `lib/bot.ts` receives the same redacted view a player receives. Expert samples possible arrangements of the unseen cards and evaluates short rollouts.
- `app/` renders the table and collects player intentions. Online tables poll the server while open and recover the same seat from the session cookie and invite link after refresh. Server-side deadlines advance on the next active request.
- `lib/server.ts` validates requested moves, uses secure shuffling and applies per-view redaction. Optimistic version checks and request IDs serialize concurrent updates and make repeated moves safe.
- Supabase PostgreSQL persists profiles, credentials, sessions, rooms, moves, results and rating. Passwords are hashed with bcrypt and session tokens are hashed at rest. The browser receives a revocable HTTP-only session cookie. The scoped server-to-database RPC checks a separate secret before accessing private tables.
- Rating changes apply to public human-only matches. Private and mixed matches contribute to profile statistics without changing rating. Browser-local practice does not submit results. Username and password accounts do not require email.
