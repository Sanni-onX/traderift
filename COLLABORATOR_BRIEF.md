# TradeRift collaborator brief

As of 2026-10-04. Live demo: https://traderift-battleground.sanni-onx.chatgpt.site/

## The product

TradeRift turns a short Long/Short price prediction into a visual battle. Players choose a side and a demo margin during a 10-second lobby. A 30-second battle then follows a live BTC, ETH, or MON price. The price at the end of the lobby is the shared opening mark. Price movement powers the winning side's combat strength and continuous casualties; army size changes the number of visible soldiers, not the outcome or proportional endurance. The losing army is eliminated before the next round starts.

The paper-trading payout is binary: a correct side held to settlement returns 1.97x margin, an incorrect side returns zero, and an exact draw returns 0.97x. During battle a player can retreat and lock an evolving cash-out value. The visual army uses one soldier per demo USD of margin. The initial paper balance is $250 and the per-round position cap is $250.

## What is implemented

- Responsive Thundersteppe open-field arena in Three.js, with articulated 3D Storm Corsairs, formations, strikes, knockback, falling soldiers, terrain, weather, camera controls, and sound controls.
- Live Coinbase Exchange last-trade WebSocket feed with a REST bootstrap/fallback, freshness checks, and BTC/ETH/MON pair selection. Practice mode has explicitly simulated scenarios.
- Client-side 10-second lobby and 30-second battle lifecycle, position accounting, early retreats, binary settlement, local battle feed, and round history.
- Username-only guest signup for the public demo. A browser-held guest token identifies the player; Cloudflare D1 stores the roster and one result per player/round. The Friends board shows online status, side, live PnL, wins, and cumulative demo PnL. The Round board separately shows simulated commanders.
- Separate `/onchain` Monad testnet prototype: Solidity escrow and round contract, mock USD token, wallet connection, capped session authorization, relayed entries and retreats, withdrawals, settlement claims, and contract tests.

## Important boundaries

- The main battlefield is a paper demo. Coinbase prices are real, but its positions, opponents, round clock, and payouts are client-side simulations. Each visitor has a separate round; there is no shared match server yet.
- Friend scores are reported by each browser to D1. They are useful for a friendly demo, but are not tamper-resistant or authoritative trading records. A username is not a secure account.
- The `/onchain` page is separate from the paper battlefield. No deployed Monad contract addresses or funded operator/relayer credentials are configured in this repo, so the hosted page is not currently a functioning onchain trading deployment.
- The testnet operator is trusted and posts Coinbase-derived price marks. It has no durable restart recovery. The contract has not had a security audit and must not be used for real funds.
- The public Site is currently deployed through a separate Sites source repository. Pushing this standalone GitHub repo alone does not deploy the website.

## Code map

| Area | Files |
| --- | --- |
| Arena UI and 3D scene | `app/page.tsx`, `app/battlefield.tsx`, `app/battle-environment.ts`, `app/globals.css` |
| Round, payout, and combat models | `lib/arena.ts`, `lib/combat.ts` |
| Live prices | `lib/markets.ts`, `lib/use-markets.ts`, `app/api/markets/route.ts` |
| Guest leaderboard | `lib/use-demo.ts`, `lib/demo-server.ts`, `app/api/demo/`, `db/`, `drizzle/` |
| Monad prototype | `app/onchain/page.tsx`, `contracts/`, `contracts-test/`, `scripts/` |

## Run locally

Use Node 22.13 or newer. On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`.

```sh
npm ci
npm run dev
npm test
npx tsc --noEmit
npm run build
npm run contracts:test
```

The guest leaderboard needs the local D1 migration before signup works. Build once, then run:

```sh
npx wrangler d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_busy_beyonder.sql
```

See `README.md` and `.env.example` for testnet deployment and operator setup. Never commit private keys.

## Suggested next milestones

1. Decide whether the hackathon demo should prioritize the paper battleground, an actually usable Monad testnet loop, or both connected end to end.
2. Build a shared authoritative round clock and position service, then render one synchronized battlefield for all friends. Server-verify score reports instead of trusting browsers.
3. Deploy and configure the Monad testnet contracts, relayer, and resilient operator. Connect battlefield actions and player state to confirmed contract events.
4. Replace the trusted price mark before any real-value use, review contract economics and failure paths, and get an independent security review.
5. Continue visual work on character animation, combat readability, and battle climax; test across mobile and desktop.

The existing unit suite covers the arena, combat, and market logic. The older cinematic browser test is currently flaky at a casualty-count assertion and should be diagnosed alongside combat work.
