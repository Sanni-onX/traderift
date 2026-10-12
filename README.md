# TradeRift

Long/Short price predictions played as a 3D Thundersteppe battle with Storm Corsairs.

## Current Build: 2026-10-12

- `/` is the **Monad testnet game inside the original battlefield interface**. Wallet funding and session authorization open in a dialog; deploy, retreat, and claim remain in the command panel beside the battle.
- `/practice` is the separate paper game, with username-only signup, the shared D1 friends board, a simulated $250 account, live Coinbase prices or explicit generated scenarios, and the original cinematic combat.
- `/onchain` redirects to `/`; it is no longer a disconnected numbers-only dashboard. `/setup` remains the browser deployment/admin path.
- Coinbase Exchange ticker WebSocket updates BTC, ETH and MON visuals immediately; REST bootstraps and recovers the feed. A one-second price animation is not an invented market tick. Quiet markets legitimately have fewer trades; quotes older than 15 seconds are visibly stale.
- Contract round times, opening marks, stake totals, wallet credit, retreat previews, and final payouts drive the real game. Coinbase animation prices **do not calculate token payouts**.

## Armies and Bias

The Monad battlefield always has 100 ambient soldiers. A pre-opening 60-second tape in the browser allocates these 30-70 per side from net price movement divided by the observed price range. Less than three valid samples produces 50/50. The split locks when the round opens; joining a running round only uses available pre-opening samples. This is a visual momentum heuristic, not a prediction guarantee or settlement input. Browsers with different observation histories can have different ambient splits; a shared server bias snapshot is a future improvement.

Contract-confirmed long and short margin totals add reinforcements at **1 tUSD = 1 soldier**. Retreat reduces that side's committed troops; claims do not rewrite the historical deployed totals. Whole-tUSD stakes are offered by the UI. The renderer caps visible units at 500 per side for performance; economic exposure has no renderer cap.

Army size changes spectacle, not proportional endurance or advantage. Price versus the authoritative opening mark drives strength and continuous casualties. Only an actual confirmed closing mark determines victory. Visual elimination may continue after financial settlement; animation never postpones or changes a claim.

## Playing on Monad Testnet

1. Open `/`, connect an EVM wallet and switch to Monad testnet (chain ID 10143).
2. Open the wallet panel, obtain public-mint test tUSD, and approve/deposit it into the vault. The wallet needs test MON for setup transactions.
3. Authorize a one-hour session with a per-round cap equal to the selected stake and a budget of 90 such entries. The session key stays only in this tab. Refreshing, disconnecting, or changing wallet/network invalidates local session access. Revoke or authorize again as needed. While the server relayer is funded, subsequent entries and retreats need one tap and no wallet prompt.
4. BTC/ETH/MON each cycle through a ten-second deployment lobby and a thirty-second battle even with no players. Empty rounds are Coinbase-driven visuals and cost no Monad gas. During a lobby, choose a side and stake, then **Deploy next round**. A signed request queues the funded Monad lobby, and the tab submits the bid when that chain lobby is confirmed. Without a valid session, the wallet prompts for the request message and entry transaction. Late mined entries may revert. Entries are closed after the chain opening deadline.
5. During the 30-second battle, retreat when the operator mark is at most two seconds old. Displayed cash-out is the contract preview, not a promise of execution at that amount. Mark changes and confirmation timing affect the final returned amount.
6. A held winning position returns **1.97x total stake**, a loser returns zero, and an exact opening/closing tie returns 0.97x. Claim transfers the result into vault credit; withdraw moves available credit back to the wallet. The battlefield advances to subsequent rounds whether or not a prior payout is claimed.
7. Missing timely opening/closing marks allow permissionless cancellation and full-margin refunds after the five-second timeout. The game exposes claims/refunds in the command panel and retains public unclaimed round IDs in this browser. Contract funds remain claimable independently of that cache.

Session entry/retreat requires a configured, funded server relayer. `/api/relay` GET reports availability without exposing keys. When unavailable, the game uses direct wallet signing and disables session authorization. It never silently substitutes a paper trade or retries a signed entry through another route.

## Deployed Contracts

Monad testnet only; these public addresses are the fallback when public environment values are empty:

- MockUSD: `0x07ac30bd6ab41f91e47f0fbadb63ade4ce7edb6c`
- Arena: `0x324282dd4e739c36d1c4c8440372de0fb7cf71a7`
- Oracle wallet: `0x7Fa2aE5Fa75dcbF4Be96d4500d883e24438AC1F1`

MockUSD is freely mintable and has no monetary value. No NFTs or round receipts are minted. The contract reserves the full winning liability per entry, independently of the opposing team's deposits.

## Run and Verify

Node 22.13+ and Chrome for browser QA. On Windows use `npm.cmd` if PowerShell blocks `npm.ps1`.

```sh
npm ci
npm run dev
npm test
npx tsc --noEmit --incremental false
npm run contracts:test
npm run test:browser
npm run test:onchain-browser
npm run build
```

Browser tests expect the local app on port 5173. They use mocked market/wallet/RPC data and verify 3D pixels, mobile/desktop layouts, real session signatures, deposits, troop additions, stale retreat locking, and claims without spending wallet funds. Solidity tests cover actual contract economics and authorization locally. Test images and process logs belong in ignored `outputs/`.

Practice's D1 signup/score service needs its migration in development:

```sh
npx wrangler d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_busy_beyonder.sql
```

## Operator and Hosting

Use dedicated testnet-only oracle and relayer wallets; never commit or publish their keys in browser code. `.env.example` lists configuration. Keep `.env` ignored. Set `TRADERIFT_ARENA` and `ORACLE_PRIVATE_KEY` for the operator; set `TRADERIFT_RELAYER_KEY` only in the server's private hosting environment.

```sh
npm run contracts:build
npm run contracts:operator
```

The operator loads local `.env` if present. `TRADERIFT_OPERATOR_SITE_URL` selects the request API host (default: the current public Site). `TRADERIFT_OPERATOR_MAX_SPEND_MON` defaults to **2 MON per process run**; restarting resets the limit, so it is not a durable daily budget. Full-round costs are reserved before scheduling; conservative fees include failures, and closing fees take priority over intermediate marks. Health reports readiness or the funding/budget pause reason.

Only funded, signed player requests trigger _onchain_ rounds. Each browser renders synchronized empty visual rounds between them. The D1 queue checks wallet/session ownership, vault credit, scoped session limits, 90-second expiry, and a 40-second per-wallet/market cooldown. Operator polling and acknowledgements are authenticated by the deployed oracle wallet; its private key is never uploaded. Acknowledgements bind their body to the signature and require confirmed chain rounds. An idle operator makes **zero chain writes**. Unentered requested rounds incur one creation transaction but no open/mark/close writes and expire locally without a fabricated financial result. Funded rounds still need paid fresh marks because the existing contract requires a mark no older than two seconds for retreat. Removing those writes requires a contract redesign with signed cash-out quotes.

Independent Coinbase WebSocket and REST collectors preserve boundary observations while transaction requests wait. Reconnection guards recursive socket errors. Last-trade prices are not assumed to represent new trades every second. Scheduling includes two seconds of inclusion allowance around the ten-second deployment target; the UI displays the actual chain deadline. Recent round state is loaded with a multicall. The operator must run persistently; it is not a browser task or a Cloudflare request handler.

Monad charges the full submitted gas limit ([official gas pricing](https://docs.monad.xyz/developer-essentials/gas-pricing), checked 2026-10-12). At the observed 102 MON-gwei, a 65,000-gas mark costs 0.00663 MON versus 0.0255 MON for the old 250,000-gas ceiling. A conservative single-market full-round budget is about 0.228 MON, not a measured bill or uptime guarantee. Gas ceilings pass local contract tests; the new player-triggered financial entry/retreat/settlement still needs a funded user walkthrough. Late or missing boundary prices refund stakes, never substitute a later price. The system clock must agree with chain time within two seconds at startup.

The current public Site uses Vinext/Cloudflare and its D1 friends board. GitHub push alone does not publish it. A Railway move still requires a production Node/server adapter, D1 replacement or remote storage for Practice scores, secure runtime keys, and an always-on operator service. No Railway deployment has been performed.

## Boundaries and Remaining Work

- Testnet prototype with a trusted Coinbase-derived operator, not a decentralized oracle, audited contract, or real-money product.
- The onchain table currently shows the connected wallet's verified position, not a complete multi-wallet ranking. Other users' stakes are included in army totals. Event indexing and a shared verified leaderboard remain to build.
- Practice friend results are browser-reported scores, not verified financial records. They never populate the Monad game.
- Public hosting needs a funded private relayer secret; local `.env` does not configure hosted secrets. The local operator must be funded and running or moved to persistent hosting.
- Session nonce management coordinates within a server process. Multi-instance relaying needs durable nonce coordination and rate limiting before production scale.
- A production release requires an independent/verifiable price source, security review, resilient service operation, and legal/compliance assessment.

## Code Map

- `app/page.tsx`, `app/practice/page.tsx`: shared battlefield layout and separate modes.
- `app/wallet-panel.tsx`, `lib/use-chain-arena.ts`: wallet, vault, session, polling, transactions and claims.
- `lib/chain-battle.ts`: contract-to-scene projection, visual bias and authoritative settlement helpers.
- `app/battlefield.tsx`, `app/corsair-units.ts`, `app/battle-environment.ts`, `lib/combat.ts`: 3D scenery, units and price-driven combat.
- `lib/use-markets.ts`, `lib/markets.ts`, `app/api/markets/`: Coinbase feed, freshness and fallback.
- `lib/arena.ts`, `lib/use-demo.ts`, `app/api/demo/`, `db/`, `drizzle/`: isolated Practice simulation and guest scores.
- `contracts/`, `contracts-test/`, `scripts/run-operator.mjs`, `app/api/relay/`: Monad settlement and service processes.

Official protocol documentation: https://docs.monad.xyz/ ; renderer: https://threejs.org/docs/ . Hackathon research is in the parent workspace.
