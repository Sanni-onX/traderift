# TradeRift Collaborator Brief

Updated 2026-10-11. Public Site: https://traderift-battleground.sanni-onx.chatgpt.site/

## Where We Stand

The main `/` experience is now the Monad testnet game in the original Thundersteppe/Storm Corsair 3D battlefield. Deposits and session setup live in a wallet dialog; the existing command panel performs actual entries, retreats and claims. The old separate `/onchain` dashboard redirects to the game. `/practice` retains the paper demo and username-only Friends board.

Coinbase drives fast live visual prices for BTC, ETH and MON. Contract round times and marks are authoritative for entry locks, cash-out previews and settlement. A 100-soldier ambient crew is split by capped browser-observed pre-round momentum; confirmed stakes add soldiers at 1 tUSD each. Army size has no economic or endurance advantage.

## Implemented

- Original 3D field, Storm Corsairs, camera/sound tools, continuous casualties, and responsive layout preserved.
- Wallet connect/network switching, test-token mint, approve/deposit, withdraw, scoped one-hour sessions, signed relayed or direct entries/retreats, claim/refund controls, and past unclaimed position recovery in the current browser.
- Chain-based timing and midpoint. No new joins after opening; no fake fixed opening price during deployment.
- Real contract army totals instead of simulated opponent stakes. Current onchain table is the connected wallet's verified position.
- Operator runs independent market loops, resumes recent rounds, cancels missed marks for refunds, and pauses at low gas balance.
- Separate Practice mode with live/generated prices, paper balances, scenario controls, and D1-backed browser-reported friend scores.
- Unit, Solidity and browser tests; browser wallet flows use mocks without spending testnet funds.

## Deployment Facts

Monad testnet chain 10143:

- Token: `0x07ac30bd6ab41f91e47f0fbadb63ade4ce7edb6c`
- Arena: `0x324282dd4e739c36d1c4c8440372de0fb7cf71a7`
- Oracle: `0x7Fa2aE5Fa75dcbF4Be96d4500d883e24438AC1F1`

The operator has opened and settled real BTC, ETH and MON testnet rounds. That does not establish a full real-wallet game audit. The oracle needs ongoing gas funding. Hosted relayer secrets are separate from local `.env`; never place keys in `NEXT_PUBLIC_` variables. The operator needs persistent hosting, not just a web deployment.

## Remaining Priorities

1. Fund and host the operator continuously; securely configure and fund the hosted relayer. Complete a deliberately funded real-wallet player cycle before submission.
2. Index Entered/Exited contract events for a complete multi-wallet leaderboard and shared trade feed. Current UI does not fabricate other players' rankings.
3. Replace browser-local ambient bias with a shared pre-round snapshot if identical visual splits across viewers are required.
4. Harden relay nonce coordination across instances, rate limiting, monitoring, operator recovery and quote provenance.
5. Prepare the submission video/docs and finalize hosting. Railway would require a production server adapter and a solution for the current Cloudflare D1 dependency; it has not been deployed there.

No real funds: the mintable tUSD token has no monetary value; the trusted operator and unaudited contract are testnet-only. Visual casualties never determine payouts.

## Local Development

Use Node 22.13+. See `README.md` for configuration and D1 migration.

```sh
npm ci
npm run dev
npm test
npx tsc --noEmit --incremental false
npm run contracts:test
npm run test:browser
npm run test:onchain-browser
npm run build
npm run contracts:operator
```

GitHub source and Sites publishing are separate. Check the latest published version before assuming a Git push changed the public URL. Code map and hosting limitations are in `README.md`.
