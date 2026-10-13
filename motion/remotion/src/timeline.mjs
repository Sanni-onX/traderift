export const FPS = 30;
export const BPM = 120;
export const BAR = 2;
// All scene boundaries are musical bars. Audio and pointer events share these objects.
const make = (rows) => {
  let start = 0;
  return rows.map(
    ([id, seconds, number, label, headline, support, focus, events = []]) => {
      const scene = {
        id,
        seconds,
        start,
        number,
        label,
        headline,
        support,
        focus,
        events,
      };
      start += seconds;
      return scene;
    },
  );
};
export const timelines = {
  pitch: make([
    ['cover', 4, '', '', '', '', 'cover'],
    [
      'connect',
      4,
      '01',
      'THE IDEA',
      'Trading becomes\nbattle.',
      'For traders who want play, not another chart.',
      'wide',
      [{ at: 2.3, type: 'tap', target: 'connect' }],
    ],
    [
      'fund',
      6,
      '02',
      'YOUR WAR CHEST',
      'Fund once.\nKeep playing.',
      'A limited session powers one-tap entries.',
      'wallet',
      [
        { at: 1, type: 'typing', target: 'amount' },
        { at: 2.8, type: 'tap', target: 'fund' },
        { at: 4.2, type: 'notify', target: 'ready' },
      ],
    ],
    [
      'deploy',
      6,
      '03',
      'CHOOSE YOUR SIDE',
      'Your stake.\nYour soldiers.',
      '25 tUSD adds 25 Storm Corsairs to your side.',
      'command',
      [
        { at: 1, type: 'tap', target: 'long' },
        { at: 1.8, type: 'typing', target: 'stake' },
        { at: 3, type: 'tap', target: 'deploy' },
        { at: 4.2, type: 'send', target: 'deployed' },
      ],
    ],
    [
      'battle',
      8,
      '04',
      'PRICE IS POWER',
      'Watch the\nmarket fight.',
      'Live price movement drives the clash.',
      'battle',
      [
        { at: 2, type: 'impact' },
        { at: 4, type: 'impact' },
        { at: 6, type: 'impact' },
      ],
    ],
    [
      'payout',
      6,
      '05',
      'THE PAYOFF',
      'Hold. Win.\nClaim.',
      'A winning 25 tUSD stake returns 49.25 tUSD.',
      'position',
      [
        { at: 1.2, type: 'win' },
        { at: 3.8, type: 'tap', target: 'claim' },
      ],
    ],
    ['close', 6, '', '', '', '', 'cover'],
  ]),
  technical: make([
    ['cover', 4, '', '', '', '', 'cover'],
    [
      'connect',
      6,
      '01',
      'CONNECT',
      'Enter the\nbattleground.',
      'Connect a wallet on Monad testnet.',
      'wide',
      [
        { at: 1.8, type: 'tap', target: 'connect' },
        { at: 3, type: 'notify', target: 'connected' },
      ],
    ],
    [
      'fund',
      8,
      '02',
      'FUND',
      'Open your\nwar chest.',
      'Deposit test tokens. Complete the setup signatures.',
      'wallet',
      [
        { at: 1, type: 'typing', target: 'amount' },
        { at: 3, type: 'tap', target: 'fund' },
        { at: 6, type: 'notify', target: 'ready' },
      ],
    ],
    [
      'session',
      6,
      '03',
      'AUTHORIZE',
      'One session.\nOne-tap play.',
      'Limited to one hour, with a per-round cap and budget.',
      'wallet',
      [{ at: 4, type: 'tap', target: 'return' }],
    ],
    [
      'deploy',
      8,
      '04',
      'DEPLOY',
      'Pick a side.\nJoin the lobby.',
      '10 seconds to enter. No new entries after opening.',
      'command',
      [
        { at: 1, type: 'tap', target: 'long' },
        { at: 2, type: 'typing', target: 'stake' },
        { at: 3.5, type: 'tap', target: 'deploy' },
        { at: 5, type: 'send', target: 'deployed' },
      ],
    ],
    [
      'battle',
      14,
      '05',
      'BATTLE',
      'Price moves.\nArmies clash.',
      'Coinbase drives the display; operator marks settle on Monad.',
      'battle',
      [
        { at: 2, type: 'impact' },
        { at: 6, type: 'impact' },
        { at: 10, type: 'impact' },
      ],
    ],
    [
      'retreat',
      8,
      '06',
      'RETREAT',
      'Leave before\nthe final blow.',
      'A session-signed retreat requests the onchain cash-out.',
      'position',
      [
        { at: 3, type: 'tap', target: 'retreat' },
        { at: 5.4, type: 'notify', target: 'retreated' },
      ],
    ],
    [
      'payout',
      6,
      '07',
      'OR HOLD',
      'Win the round.\nClaim the return.',
      'Alternative outcome: 1.97x total return. Claim uses your wallet.',
      'position',
      [
        { at: 1, type: 'win' },
        { at: 3.8, type: 'tap', target: 'claim' },
      ],
    ],
    ['close', 4, '', '', '', '', 'cover'],
  ]),
};
export const duration = (kind) =>
  timelines[kind].reduce((n, s) => n + s.seconds, 0);
export const allEvents = (kind) =>
  timelines[kind].flatMap((s) =>
    s.events.map((e) => ({ ...e, at: e.at + s.start })),
  );
export const EXAMPLE = {
  margin: 25,
  initialVault: 100,
  open: 82644.43,
  winningReturn: 49.25,
  round: 1,
};
