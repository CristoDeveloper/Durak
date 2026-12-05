# Briarwatch

Briarwatch lives in Eclipsar Play at `/briarwatch`. It has a dedicated engine, illustrations, rules and saved data. When signed in, the same profile and session used by Durak reappear in Briarwatch.

## Development

- Run `npm install` and `npm run dev` on Node 24. Solo campaign and training are available offline after the bundles load.
- Apply the Briarwatch migration after the original Durak migration. Vercel uses the existing Supabase URL, publishable key and server bridge.
- Run `npm test` for game logic and `npm run test:e2e` for the browser. With `BRIAR_TEST_ONLINE=1` and configured Supabase credentials, the integration tests create authenticated rooms against the database. Run `BRIAR_E2E_ONLINE=1 DURAK_E2E_URL=https://eclipsar-play.vercel.app npm run test:e2e -- --project=desktop e2e/briar-online.spec.ts` for isolated browser sessions against the deployed site.

## Engine

The deterministic game state lives in `lib/briar.ts` and advances every 100 ms. One seeded generator controls decks and waves. Collision detection uses lane indexing, and co-op limits plants and resources to their plot. React displays menus, cards and statistics. Canvas caches its terrain, positions artwork, animates effects, and interpolates projectiles and raiders between game ticks. Pointer coordinates are normalized to field coordinates. With the canvas focused, arrow keys select a cell, Enter uses a selected card and G gathers a light.

## Online protocol

Browser intents are validated by the server against a deterministically replayed checkpoint and action trail. The server authorizes the member, determines their role and checks cooldowns, ownership, resources and results. Simultaneous actions use compare-and-swap revisions with retry and UUID deduplication. Storage receives accepted actions, checkpoints and results. Clients interpolate locally between authoritative snapshots, with polling about every 1.26 seconds while active. A recurring presence heartbeat and room URL support reconnects. Private duel roles are configurable, public roles are random, and duel rematches swap them. Co-op spectators keep following the board.

The netcode targets two or three players and stays within the existing Vercel/Supabase project. It has no dedicated persistent game server. The platform currently uses invite links and room codes rather than a friends graph.

## Add content

1. Add the unit identifier and data in `lib/briar-roster.ts`. Search for matching behavior before introducing a new one.
2. Put the unit into the appropriate campaign deck, director tier or duel roster in `lib/briar.ts`.
3. Assign the unit's sprite cell in `lib/briar-render.ts`. The original atlas is a four-by-four transparent image at `public/briar/sprites.png`. Variants can share a sprite. The Canvas renderer and CSS almanac use the same cell index.
4. For a new behavior, add the behavior to the typed rules, implement its effects, and test it with a deterministic scenario. Verify ownership, cooldown and collision behavior in multiplayer as well.

The campaign records level progress, discovery and three achievements. Online rankings and results come from the server. Campaign saves are stored locally and, on a signed-in profile, synced separately from competitive results.
