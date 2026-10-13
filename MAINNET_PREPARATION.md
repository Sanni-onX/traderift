# TradeRift mainnet preparation

Reviewed 2026-10-13. User selected real USDC stakes and payouts. Changes stay on the local `mainnet-usdc-preparation` branch; do not push or update Railway yet.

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

Current status: local preparation, not deployed, not independently audited, not approved for unrestricted real-fund play. No mainnet transaction has been sent and no changes have been pushed.

## Verification

- 13 contract tests passed, including four mainnet hardening tests.
- Five network configuration tests and all 41 existing game tests passed.
- TypeScript check and local mainnet Railway production build passed.
- Read-only mainnet check verified chain 143, native USDC code and six decimals at block 113084569 on 2026-10-13.
- Local preview at http://localhost:3011 uses USDC labels, blocks the test-token setup page, hides the faucet and legacy testnet vault, and reports the relayer unavailable until configured.
