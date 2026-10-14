# TradeRift mainnet preparation

Updated 2026-10-14. User selected real USDC stakes and payouts and authorized publishing the preparation with Mainnet locked until the payout reserve is funded. Testnet remains the active deployment.

## Confirmed network and collateral

- Monad mainnet chain ID: 143. Public RPC: https://rpc.monad.xyz.
- Circle native USDC: `0x754704Bc059F8C67012fEd69BC8A327a5aafb603`.
- Existing freely minted MockUSD is for testing only. Mainnet uses the existing USDC contract, not a new token.
- Testnet vault balances, sessions, and positions do not migrate to mainnet.

Sources checked 2026-10-13:
- https://docs.monad.xyz/developer-essentials/network-information
- https://developers.circle.com/stablecoins/usdc-contract-addresses
- Installed viem Monad chain definition, validated against the RPC by `contracts:prepare:mainnet`.

## Prepared locally

- Explicit mainnet/testnet network selection across the wallet, relayer, session signature domains, operator, and request authentication.
- Mainnet rejects known testnet addresses and collateral; no default mainnet arena. Faucet and test-token deployment are blocked on mainnet.
- Practice and cinematic combat remain available. Mainnet collateral is labeled USDC throughout the battlefield and wallet panel.
- Network, arena, and player scope the local position cache and browser session keys.
- Mainnet session budget is capped by current vault credits at authorization; the per-round cap cannot exceed the arena stake limit. Approvals cover the requested deposit amount, not unlimited token allowances.
- Separate `TradeRiftMainnetArena` inherits the existing arena mechanics and starts with entries paused.
- Immutable per-entry stake and aggregate reserved-payout ceilings. Two-step owner transfer; oracle replacement requires entries paused.
- Entry pause leaves settlement, claims, refunds, retreat, and credit withdrawals available.
- Read-only mainnet preparation command verifies RPC chain, USDC code/metadata, and fresh blocks. With public wallet addresses and limits it generates unsigned deployment calldata and a gas estimate. It never signs, broadcasts, mints, or funds.

## Funding model

This is a house-backed fixed-return prediction arena, not matched exchange positions. The contract conservatively reserves 1.97 times every live stake, regardless of side. Each new stake contributes its own margin, leaving 0.97 times the stake to be covered by unencumbered house reserve.

Example only: a 100 USDC stake requires at least 97 USDC of free reserve at entry and reserves a 197 USDC maximum payout. A 1,000 USDC aggregate reserved-payout cap supports at most about 507.61 USDC of simultaneous stakes. It is not a daily loss limit. Keep payout reserve separate from player credits and MON gas balances.

Seed reserve by transferring USDC directly to the arena. Calling `deposit` instead credits the sender and does not seed free house reserve. Funding is a separate wallet transaction requiring an agreed amount.

## Remaining release work

1. Review and test the price/retreat economics. Settlement trusts a single operator; the contract does not verify Coinbase or external oracle proofs. A compromised oracle can determine outcomes. A current onchain mark can lag live market movement, allowing informed early exits. Entry timing and the 1.97x return also need economic stress tests. Pause/caps do not solve these issues.
2. Obtain independent contract review. Existing tests and new hardening tests do not constitute an audit.
3. Add persistent operator and relayer spending controls. The existing operator cap resets at process restart; the relayer has no persistent gas budget or distributed duplicate-request lock. Single instance/nonce handling and RPC limits need production review.
4. Choose the public owner, deployer, oracle and relayer addresses, reserve funding amount, immutable stake cap and exposure cap. Use dedicated mainnet operational keys, not the hackathon service keys. No keys belong in chat, Git or client code.
5. Deploy and verify the mainnet arena while paused. Fund gas wallets and the agreed USDC reserve; inspect contract token, owner, oracle, caps and pause state.
6. Validate deposit, authorization, lobby entry, retreat, win/loss/tie, missed-mark refund, claim, withdrawal and wallet/network changes against mainnet with an agreed small amount.
7. Deploy a separate mainnet application/operator environment and database; testnet submission remains reachable. The health database and operator site must belong to the same network. Enable entries only after release checks.

## Commands

```powershell
npm.cmd run contracts:test
npm.cmd run test:network
npm.cmd run contracts:prepare:mainnet
```

For unsigned deployment preparation, supply public addresses and USDC-denominated caps:

```powershell
npm.cmd run contracts:prepare:mainnet -- --owner <PUBLIC_OWNER> --oracle <PUBLIC_ORACLE> --deployer <PUBLIC_DEPLOYER> --max-stake <USDC_LIMIT> --max-reserved <USDC_LIMIT>
```

Current status: mainnet preparation integrated behind a funding lock. No mainnet contract has been deployed and no mainnet transaction has been sent. Security and economic review remain required before real-fund launch.

## Funding Lock And Activation

- Testnet and Practice stay playable. Selecting Mainnet checks `/api/mainnet/status` and opens a funding notice while unavailable. It does not switch the wallet or discard the current game.
- `TRADERIFT_MAINNET_ENABLED` is server-only and defaults to disabled. Publishing this code does not enable mainnet.
- Before enabling mainnet, finish release review, deploy/verify the arena paused, configure the dedicated mainnet app/operator and gas wallets, and transfer the agreed USDC reserve directly to the arena.
- Configure `NEXT_PUBLIC_TRADERIFT_NETWORK=mainnet`, the native USDC token, the new arena address, and mainnet RPCs on the dedicated mainnet deployment. Keep its database separate from Testnet. The existing app supports these settings without another game rewrite.
- Configure `TRADERIFT_MAINNET_ARENA` consistently and optionally set `TRADERIFT_MAINNET_MIN_RESERVE_USDC` to the agreed reserve floor. The readiness check always requires free reserve of at least 0.97 times the maximum allowed stake, even if the configured floor is zero.
- Owner unpauses the funded contract only after review. Explicitly set `TRADERIFT_MAINNET_ENABLED=true` on the mainnet deployment and on the Testnet deployment that links to it. Set `TRADERIFT_MAINNET_URL` on Testnet to the separate HTTPS mainnet app URL. Until all conditions are met, the Mainnet option stays locked.
- Readiness checks chain 143, native USDC collateral, fresh blocks, stake/exposure settings, free reserve and contract pause state. Missing config, RPC errors, paused entries or insufficient reserve all keep mainnet blocked.
- The wallet blocks mainnet deposits/session setup, the relayer blocks new entries and the operator request endpoint rejects new player intents while locked. The mainnet contract also refuses player deposits while paused or without backing for its maximum stake. Its entry reserve checks remain authoritative.
- Withdrawals, payout/refund claims, session revocation and retreat of existing positions are not disabled by the app's entry lock. There are no existing mainnet positions today.
- Funding never silently enables the game. Activation requires the explicit server setting and owner unpause. No mainnet keys, reserve funds or gas are needed to publish the locked integration.

## Verification

- 14 contract tests passed, including mainnet pause, deposit funding, stake/exposure caps and ownership tests.
- 13 network/readiness tests and all 41 existing game tests passed (68 total).
- TypeScript check and local mainnet Railway production build passed.
- Read-only mainnet check verified chain 143, native USDC code and six decimals at block 113084569 on 2026-10-13.
- Desktop (1440px) and mobile (390px) funding notices were inspected for fit. The Mainnet button opens a notice without navigating or switching the wallet.
- Local mainnet HTTP checks confirmed `ready: false` / `unfunded` and HTTP 503 rejection for both relayer entry actions and player round requests.
- The mainnet preview uses USDC labels, blocks the test-token setup page and hides the faucet and legacy testnet vault.
