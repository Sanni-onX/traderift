# TradeRift Motion Studio

## Published Media Packaging

The 54 MB technical desktop export is stored losslessly in `media/submission/` as six-megabyte parts to avoid upload timeouts on this connection. From the repository root, run `node scripts/assemble-submission-media.mjs` to reconstruct it in `public/submission/`. The Railway build runs this automatically. Every part and the complete MP4 are SHA-256 verified before the file is used. The original MP4 bytes, resolution, audio and quality are unchanged.

Frame-driven Remotion source for the 40-second product pitch and 64-second technical walkthrough. Desktop: 1920 x 1080. Portrait: 1080 x 1920. Both run at 30 fps. The first frame is a finished cover.

## Render

Uses project-local dependencies and the existing Chrome installation, not a separate video editor or downloaded browser.

```sh
npm ci
npm run audio
npm run battle
node scripts/render.mjs lobby
npm run review
node scripts/contact.mjs
npm run render
node scripts/finalize.mjs
node scripts/audit.mjs
```

`scripts/render.mjs` has the Windows Chrome path. Adjust `browserExecutable` on another machine. `node scripts/render.mjs all pitch-desktop` renders one composition.

The existing FFmpeg installation normalizes full-range browser frames to Rec.709 H.264, adds fast-start metadata, and decodes all four final files for validation. Final deliverables are in `renders/final/`. Source masters remain in `renders/`.

## Sources And Truthfulness

- UI labels, colors, type, control order and wallet dialog were read from the TradeRift app at commit `f359efd`: `app/page.tsx`, `app/wallet-panel.tsx`, `app/globals.css`, `lib/use-chain-arena.ts`, and `lib/arena.ts`.
- `public/icon.svg` is the exact website crossed-swords logo. Arial, mint, coral, muted gold and near-black green come from the product.
- `src/product/` contains copies of the actual combat simulation, Storm Corsair meshes and Thundersteppe environment. Only module imports and asset resolution were adapted for Remotion. `Battle.tsx` drives these at fixed time steps rather than recording a browser session.
- The opening/closing illustration is original generated concept art. It is not a screenshot or a claim about in-game graphics. The device scenes use the actual game meshes and environment.
- The device UI is a reconstructed, illustrative walkthrough, not footage of signed transactions. Every walkthrough frame carries an example-data disclosure. It must not be described as recorded proof of an onchain transaction.
- The all-ones wallet address is a dummy. No private keys, real accounts, usernames, transaction hashes or environment files are loaded.
- Example values: 100 tUSD vault funding; 25 tUSD stake; 25 soldiers added to 50 baseline longs; 50 baseline shorts; round #1; BTC open 82,644.43; ETH 2,515.17; MON 0.024913; synthetic BTC path; operator mark offset; all P&L, vault balances, countdowns, army counts and session budgets shown. P&L uses the app's price/time formula. Winning return is 49.25 on 25 (1.97x total, not 1.97x profit).
- Retreat and hold-to-settlement are alternative outcomes, not two payouts from the same position. The hold scene says OR HOLD. Initial setup and payout claim need wallet confirmation; session-authorized entry and retreat use the relayer. Coinbase display estimates are distinguished from operator-submitted settlement marks.
- Gameplay time is editorially compressed. A real round is 30 seconds plus a 10-second lobby. Prices and countdowns are illustrative, not market advice or guaranteed outcomes.

## Timing And Sound

`src/timeline.mjs` is the single timing source for scenes and interaction sound cues. At 120 BPM, every scene begins on a 2-second bar. `scripts/audio.mjs` synthesizes the original stereo score and tap, typing, send, confirmation and battle effects. No stock music, licensed song, sampled recording or external soundtrack is used.

The pitch is 4/4/6/6/8/6/6 seconds. The technical walkthrough is 4/6/8/6/8/14/8/6/4 seconds. Review PNGs and contact sheets are generated for every scene in both formats before MP4 export.

Creative reference: https://prompt-motion.com/ (viewed 2026-10-13), used for the general device-frame, kinetic-caption and camera-focus approach, not copied assets or scripts.
