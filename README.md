# TradeRift

A playable 3D battlefield prototype for the Metropolis onchain finance concept.

## Thundersteppe Battlefield (2026-09-28)

The playable paper-trading arena uses the selected open-field Thundersteppe direction. Its ground, grass, rocks, puddles, and windblown anchor banners are real-time Three.js elements. The distant horizon and repeating steppe ground texture are generated bitmap assets in `public/`. The teal/brass longs and crimson/iron shorts are lit, articulated 3D units with coats, armor, helmets, shields, and polearms. Their formations move with velocity, close on nearby opponents, lunge, recoil, and fall at price-driven impacts. Sustained price pressure causes escalating live casualties, leaving only a small cleanup after price lock. Remote lightning briefly changes scene lighting but has no gameplay effect.

The price-driven combat, casualty rules, entry window, and settlement math are unchanged. The environment and character designs are visual only.

## Monad Testnet Build (2026-09-27)

`/onchain` now has Monad testnet wallet connection, vault deposits and withdrawals, a one-hour capped session authorization, relayed one-tap Long/Short entries and retreats, and settlement claims. `contracts/TradeRiftArena.sol` escrows a test USD token, rejects entries after the 10-second lobby, reserves the full 1.97x liability for every entry, settles wins at 1.97x and exact draws at 0.97x, and permits full refunds if an opening or closing mark is missed. No NFT or round receipt is minted. Events provide the position record.

The contract tests cover solvency, session replay and budget limits, entry cutoff, retreat, and missing-price refunds. The onchain page now renders its battlefield from contract round marks and committed long/short totals; casualties remain a client-side visual projection. The root paper arena is separate. The operator is a trusted party that posts Coinbase-derived price marks; this is a **testnet prototype**, not a decentralized oracle or a real-money deployment.

### Deploy on Monad testnet

1. Use a fresh wallet dedicated to Monad testnet. Never send its seed phrase or private key in chat or commit it. Add Monad testnet in the wallet and obtain test MON from the [official faucet](https://faucet.monad.xyz/). Keep separate, funded oracle and relayer wallets; those are hot wallets with no valuable assets.
2. Run `npm ci`, `npm run contracts:build`, `npm run contracts:test`, and `npm run contracts:export`. If Hardhat cannot write its global cache in a restricted Windows shell, set `LOCALAPPDATA` to a writable folder for that command. The export regenerates the non-secret browser deployment bytecode after any contract change.
3. Run `npm run dev` and open `http://localhost:5173/setup` (use the printed local port if different). Connect the owner wallet. The page is localhost-only and asks the wallet to sign each step: deploy public-mint `MockUSD`, deploy `TradeRiftArena`, and mint/transfer a 1,000 tUSD payout reserve. Confirm each address and transaction on the [testnet explorer](https://testnet.monadexplorer.com/). No key is entered into the page.
4. In the same page, set the dedicated oracle wallet address. Copy the **public** environment values into local `.env` and the hosting environment. Restart/rebuild the app after changing public variables. Set `NEXT_PUBLIC_TRADERIFT_FAUCET=true` only for the public-mint test token.
5. Store `ORACLE_PRIVATE_KEY` and `TRADERIFT_RELAYER_KEY` only in the operator and server's private environment or secrets manager, never in a public `NEXT_PUBLIC_` variable, repo, browser, or chat. Set `TRADERIFT_ARENA` to the deployed address. Fund both wallets with test MON. The owner wallet remains offline after setup.
6. Run `npm run contracts:operator` in a persistent process and the app. The operator creates BTC, ETH, and MON rounds, posts opening and live marks, and closes rounds. It must remain running; missed marks produce refundable rounds. Test one full mint/deposit/entry/retreat/claim cycle before sharing the onchain page.

The old `contracts:deploy:testnet` CLI remains available for automation but requires a local `DEPLOYER_PRIVATE_KEY`; the browser flow above is the recommended manual path. This is testnet-only, and `MockUSD` can be minted by anyone. Do not treat it as money.

In `/onchain`, mint test tokens, deposit, authorize a limited session, then enter. The session key lives only in the current browser tab. Reloading requires a new authorization; the previous one can be revoked from the wallet. A direct wallet transaction is the fallback if no session is active. The relayer needs a funded testnet key and is intentionally limited to the two signed game actions.

**Known gaps:** no deployed addresses or operator credentials are in this repo; the testnet UI cannot trade until those are supplied. The operator has no persistent recovery state across restarts. The trusted operator controls the onchain price marks. The 10-second deadline is enforced by the chain, so an entry submitted just before the cutoff can still miss it. The onchain battle scene is an illustration of contract state, not contract combat logic or a shared multiplayer render. A production release needs an independently verifiable settlement price, resilient operator service, and a contract security review.

## Run

Node 22.13 or newer. On Windows use `npm.cmd` if PowerShell blocks `npm.ps1`.

```sh
npm install
npm run dev
```

Open the Local URL printed by Vite. The initial round starts with 80 long soldiers and 150 short soldiers.

## Implemented

- Thundersteppe Three.js battlefield with articulated 3D Storm Corsair units, contact shadows, price-driven movement and casualties, nearby-opponent duels, lunges, knockback, falling soldiers, sparks, dust, arrows, and camera shock. Price displacement becomes a smoothed 0-100 battle-strength signal; army headcount changes visual scale, not endurance.
- Live BTC, ETH, and MON last-trade prices from Coinbase Exchange's public ticker WebSocket. Trade messages update the visible price and active round immediately, without waiting for a UI sampling interval. The REST adapter bootstraps prices and recovers if the stream drops; it polls more slowly while the stream is healthy. Coinbase trade timestamps determine freshness, so a market with no recent trades is marked stale rather than given invented price movement. A one-second visual heartbeat remains, but it does not fabricate quotes. Settlement, cash-out, PnL, and battle direction use the exact latest Coinbase quote. No API key is required for market data.
- Fixed-payout binary positions. Every player chooses Long/Up or Short/Down against one shared round-opening midpoint. Winning positions held to settlement return 1.97x margin, losing positions return 0, and an exact draw returns 0.97x. A live retreat value combines price distance with elapsed time, allowing winners to secure a smaller early return or losers to retreat and recover part of their margin. The uncertainty band narrows continuously near expiry, so the leading side approaches 1.97x and the trailing side approaches 0x before settlement instead of jumping at the result. One margin dollar still deploys one soldier, and realized results carry into account equity across rounds.
- One demo USD of active position size represents one soldier. The demo supports whole-dollar positions up to $250 from a $250 balance.
- Army size controls visual troop count only. It does not influence price, proportional endurance, battle strength, frontline advantage, or the winning side. Price versus round open determines the 0-100 strength split and the victor; larger armies render proportionally more simultaneous duels so identical price pressure removes roughly the same percentage from any formation.
- Every round begins with a 10-second deployment window, followed by 30 seconds of price-driven battle. The indicative Coinbase price remains live during deployment, but cannot become the opening price: entries lock at the deadline, and the first fresh Coinbase update received at or after that deadline sets one shared opening price for all reserved positions. Sustained displacement from the opening price creates proportional casualties continuously, so soldiers fall throughout the round and reversals change which legion takes losses. At price lock, the winning formation drives through the remaining defenders using the same visible strike system; the round cannot settle or open the next deployment window until every soldier on the losing side has fallen. Reserve or cancel a deployment before the deadline. New entries and re-entry are rejected by the trading model after the deadline. Existing positions can close during battle. Optional Practice mode retains battle pause and rally/selloff/flat scenarios.
- Responsive layout, camera angle/zoom/fullscreen, opt-in action sounds, reduced-motion support, keyboard focus, accessible result dialogs, and WebGL error state.
- A feature-detected, read-only WebMCP `get_battle_state` tool.

## Honest Demo Boundaries

On the root battlefield, live prices are derived from real Coinbase Exchange last-trade tickers; opponents, funds, positions, retreats, and payouts are still simulated. The separate `/onchain` testnet page uses Monad transactions. The battlefield itself has no wallet settlement, order-routing integration, or multiplayer server yet. Practice mode prices are generated and labeled accordingly. State and the running bankroll last for the current page session. Pair and mode changes are available only before the entry deadline with no reserved position, and cannot extend that deadline. No manual round reset is exposed. Sessions are local to each browser, not a shared multiplayer clock.

Visual casualties do not alter contract value. Deployed, standing, and fallen counts are shown separately. Price above open gives longs battle strength, price below open gives shorts strength, and a flat price produces nonlethal clashes. Army size and captain appearance never determine damage advantage or proportional endurance. Casualties stay down through reversals; reserves advance. A displacement-and-progress casualty cap keeps troops fighting until settlement. This is a visual metaphor, not part of the payout calculation. A maximum of 500 rendered soldiers per side exceeds this demo's possible exposure (330 long / 400 short).

Leaderboard PnL is the current retreat value minus committed margin, or the fixed settled return minus margin after the round closes. Quotes expire after 15 seconds. Deployments can be reserved without a quote, but battle cannot start until a fresh post-deadline opening price arrives. The original entry deadline stays locked during this wait. Stale quotes freeze the price-driven scene and block retreats; they never become generated prices. An active battle's clock continues during outages. Settlement uses the latest fresh L2 price at expiry, or waits for a fresh fallback quote if unavailable, so outage-delayed results are not exact-deadline fills. This client-timed prototype is not suitable for real-money settlement.

## Structure

- `app/battlefield.tsx`: render-only scene; receives army totals and market movement.
- `app/battle-environment.ts`: open steppe terrain, grass, puddles, rocks, and Corsair banners.
- `lib/combat.ts`: normalized price-driven strength, frontline movement, parallel strikes, and permanent casualties.
- `lib/markets.ts`, `lib/use-markets.ts`: quote validation, freshness, WebSocket/reconnect and polling.
- `app/api/markets/route.ts`: public Coinbase ticker adapter with timeout and a short server cache.
- `lib/arena.ts`: deterministic market scenarios, trade accounting, round settlement.
- `app/page.tsx`: arena interface and round controls.
- `app/globals.css`: responsive visual design.
- `tests/arena.test.ts`, `tests/combat.test.ts`, `tests/markets.test.ts`: accounting, combat, feed, and settlement invariants.
- `tests/browser.mjs`: desktop/mobile/wide browser checks and canvas pixel checks.
- `tests/live-browser.mjs`: unmocked Coinbase endpoint and BTC/ETH/MON reservation checks.
- `public/thundersteppe-horizon.png`, `public/thundersteppe-ground.png`: generated environment textures. The playable foreground and combatants remain 3D.
- `public/og.png`: generated social artwork, not used in the playable scene.

## Verify

```sh
npm test
npx tsc --noEmit
npm run build
```

With the dev server running on localhost:5173 and Chrome installed:

```sh
npm run test:browser
node tests/live-browser.mjs
```

Browser output images are saved to ignored `outputs/`.

Verification is covered by 21 engine tests, TypeScript checking, production build, initial-viewport fit at 1366x768, mobile (390px), wide (1920px), canvas pixel variation, 10/30-second lifecycle, army-size-independent proportional endurance, continuous real-time casualties, complete losing-army elimination, binary retreat values, 1.97x/0x/0.97x settlement, persistent bankroll, locked entry/re-entry, post-deadline opening-price sampling, Coinbase ticker parsing, measured one-second UI price cadence and continued live-price movement during an active battle, camera controls, history, and combat reversal checks. Perpl parsing remains covered as dormant research code for the future Monad integration. WebMCP uses a test registry shim; a native browser registry was not available. The patched React/Vinext stack still has seven transitive Cloudflare development-tool advisories reported by npm; no wallet secrets or real trading backend are present in this prototype.

## Next Integration

Deploy the testnet contracts, configure and run the operator and relayer, verify an end-to-end onchain round, replace the trusted testnet operator with a verifiable settlement source, harden the round service, and obtain a contract review. UI combat must remain a projection of contract state, never the source of trading outcomes.

Research date: 2026-09-25. Rendering reference: https://threejs.org/docs/ . Hackathon research is in the parent folder.

Live protocol references, verified 2026-09-25:

- https://github.com/PerplFoundation/api-docs
- https://github.com/PerplFoundation/api-docs/blob/main/websocket.md
- https://github.com/PerplFoundation/api-docs/blob/main/types.md
- https://app.perpl.xyz/api/v1/pub/context
- https://docs.monad.xyz/
