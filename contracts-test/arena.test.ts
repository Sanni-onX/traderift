import assert from 'node:assert/strict';
import { test } from 'node:test';
import { network } from 'hardhat';
import { stringToHex, parseUnits } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { OPERATOR_GAS } from '../lib/operator-timing.mjs';

const usd = (n: number) => parseUnits(String(n), 6);
const market = stringToHex('BTC', { size: 32 });

test('operator gas ceilings cover opening, repeated marks, close and cancellation', async () => {
  const { arena, oracle, publicClient, testClient, opensAt } = await fixture();
  await testClient.setNextBlockTimestamp({ timestamp: BigInt(opensAt) });
  const opening = await arena.write.reportOpen(
    [1n, 8400000n, BigInt(opensAt)],
    {
      account: oracle.account,
      gas: OPERATOR_GAS.reportOpen,
    },
  );
  assert.equal(
    (await publicClient.waitForTransactionReceipt({ hash: opening })).status,
    'success',
  );
  for (const elapsed of [1, 2]) {
    await testClient.setNextBlockTimestamp({
      timestamp: BigInt(opensAt + elapsed),
    });
    const hash = await arena.write.reportMark(
      [1n, 8400000n + BigInt(elapsed), BigInt(opensAt + elapsed)],
      {
        account: oracle.account,
        gas: OPERATOR_GAS.reportMark,
      },
    );
    assert.equal(
      (await publicClient.waitForTransactionReceipt({ hash })).status,
      'success',
    );
  }
  await testClient.setNextBlockTimestamp({ timestamp: BigInt(opensAt + 30) });
  const closing = await arena.write.reportClose(
    [1n, 8400100n, BigInt(opensAt + 30)],
    {
      account: oracle.account,
      gas: OPERATOR_GAS.reportClose,
    },
  );
  assert.equal(
    (await publicClient.waitForTransactionReceipt({ hash: closing })).status,
    'success',
  );
  const next = BigInt(opensAt + 60);
  const created = await arena.write.createRound([market, next], {
    account: oracle.account,
    gas: OPERATOR_GAS.createRound,
  });
  assert.equal(
    (await publicClient.waitForTransactionReceipt({ hash: created })).status,
    'success',
  );
  await testClient.setNextBlockTimestamp({ timestamp: next + 6n });
  const cancelled = await arena.write.cancelUnpricedRound([2n], {
    account: oracle.account,
    gas: OPERATOR_GAS.cancelUnpricedRound,
  });
  assert.equal(
    (await publicClient.waitForTransactionReceipt({ hash: cancelled })).status,
    'success',
  );
});

async function fixture() {
  const { viem } = await network.create();
  const [owner, oracle, alice, bob, relayer] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();
  const testClient = await viem.getTestClient();
  const token = await viem.deployContract('MockUSD');
  const arena = await viem.deployContract('TradeRiftArena', [
    token.address,
    oracle.account.address,
  ]);
  await token.write.mint([alice.account.address, usd(100)]);
  await token.write.mint([bob.account.address, usd(100)]);
  await token.write.mint([owner.account.address, usd(500)]);
  await token.write.approve([arena.address, usd(500)], {
    account: owner.account,
  });
  await token.write.transfer([arena.address, usd(200)], {
    account: owner.account,
  });
  for (const wallet of [alice, bob]) {
    await token.write.approve([arena.address, usd(100)], {
      account: wallet.account,
    });
    await arena.write.deposit([usd(100)], { account: wallet.account });
  }
  const now = Number((await publicClient.getBlock()).timestamp);
  const opensAt = now + 15;
  await arena.write.createRound([market, BigInt(opensAt)]);
  return {
    viem,
    owner,
    oracle,
    alice,
    bob,
    relayer,
    publicClient,
    testClient,
    token,
    arena,
    opensAt,
  };
}

test('funded entries settle at 1.97x and 0x without using other player credits', async () => {
  const { arena, alice, bob, oracle, publicClient, testClient, opensAt } =
    await fixture();
  await arena.write.enter([1n, true, usd(30)], { account: alice.account });
  await arena.write.enter([1n, false, usd(10)], { account: bob.account });
  const enteredRound = await arena.read.rounds([1n]);
  assert.equal(enteredRound[8], usd(30));
  assert.equal(enteredRound[9], usd(10));
  assert.equal(await arena.read.reserved(), usd(78.8));
  await testClient.setNextBlockTimestamp({ timestamp: BigInt(opensAt) });
  await arena.write.reportOpen([1n, 8400000n, BigInt(opensAt)], {
    account: oracle.account,
  });
  await testClient.setNextBlockTimestamp({ timestamp: BigInt(opensAt + 30) });
  await arena.write.reportClose([1n, 8400100n, BigInt(opensAt + 30)], {
    account: oracle.account,
  });
  await arena.write.claim([1n], { account: alice.account });
  await arena.write.claim([1n], { account: bob.account });
  assert.equal(await arena.read.credits([alice.account.address]), usd(129.1));
  assert.equal(await arena.read.credits([bob.account.address]), usd(90));
  assert.equal(await arena.read.reserved(), 0n);
  assert.ok((await publicClient.getBlock()).timestamp >= BigInt(opensAt + 30));
});

test('session is capped and replay protected; entry locks at the opening block', async () => {
  const { arena, alice, relayer, publicClient, testClient, opensAt } =
    await fixture();
  const session = privateKeyToAccount(generatePrivateKey());
  await arena.write.authorizeSession(
    [session.address, usd(30), usd(40), BigInt(opensAt + 90)],
    { account: alice.account },
  );
  const signature = await session.signTypedData({
    domain: {
      name: 'TradeRiftArena',
      version: '1',
      chainId: await publicClient.getChainId(),
      verifyingContract: arena.address,
    },
    types: {
      Entry: [
        { name: 'player', type: 'address' },
        { name: 'roundId', type: 'uint256' },
        { name: 'isLong', type: 'bool' },
        { name: 'amount', type: 'uint256' },
        { name: 'nonce', type: 'uint256' },
      ],
    },
    primaryType: 'Entry',
    message: {
      player: alice.account.address,
      roundId: 1n,
      isLong: true,
      amount: usd(30),
      nonce: 0n,
    },
  });
  await arena.write.enterWithSession(
    [alice.account.address, 1n, true, usd(30), 0n, signature],
    { account: relayer.account },
  );
  assert.equal(await arena.read.nonces([alice.account.address]), 1n);
  assert.equal(
    (await arena.read.sessions([alice.account.address]))[2],
    usd(10),
  );
  await assert.rejects(
    arena.write.enterWithSession(
      [alice.account.address, 1n, true, usd(30), 0n, signature],
      { account: relayer.account },
    ),
  );
  await testClient.setNextBlockTimestamp({ timestamp: BigInt(opensAt) });
  await assert.rejects(
    arena.write.enter([1n, false, usd(10)], { account: relayer.account }),
  );
});

test('retreat uses a fresh operator mark and releases the unused payout reserve', async () => {
  const { arena, alice, oracle, testClient, opensAt } = await fixture();
  await arena.write.enter([1n, true, usd(30)], { account: alice.account });
  await testClient.setNextBlockTimestamp({ timestamp: BigInt(opensAt) });
  await arena.write.reportOpen([1n, 8400000n, BigInt(opensAt)], {
    account: oracle.account,
  });
  await testClient.setNextBlockTimestamp({ timestamp: BigInt(opensAt + 10) });
  await arena.write.reportMark([1n, 8401000n, BigInt(opensAt + 10)], {
    account: oracle.account,
  });
  const expected = await arena.read.previewRetreat([1n, alice.account.address]);
  assert.ok(expected > usd(29.1) && expected < usd(59.1));
  await arena.write.retreat([1n], { account: alice.account });
  assert.equal((await arena.read.rounds([1n]))[8], 0n);
  const paid = (await arena.read.credits([alice.account.address])) - usd(70);
  assert.ok(paid >= expected && paid < usd(59.1));
  assert.equal(await arena.read.reserved(), 0n);
  await assert.rejects(arena.write.retreat([1n], { account: alice.account }));
});

test('first session entry creates the current lobby round and later entries reuse it', async () => {
  const { arena, alice, bob, relayer, publicClient, testClient, opensAt } =
    await fixture();
  const lobbyOpen = Math.ceil((opensAt + 1) / 40) * 40 + 10;
  const marketEntry = {
    domain: {
      name: 'TradeRiftArena',
      version: '1',
      chainId: await publicClient.getChainId(),
      verifyingContract: arena.address,
    },
    types: {
      MarketEntry: [
        { name: 'player', type: 'address' },
        { name: 'market', type: 'bytes32' },
        { name: 'opensAt', type: 'uint64' },
        { name: 'isLong', type: 'bool' },
        { name: 'amount', type: 'uint256' },
        { name: 'nonce', type: 'uint256' },
      ],
    },
    primaryType: 'MarketEntry' as const,
  };
  await testClient.setNextBlockTimestamp({ timestamp: BigInt(lobbyOpen - 9) });
  for (const [player, isLong] of [
    [alice, true],
    [bob, false],
  ] as const) {
    const session = privateKeyToAccount(generatePrivateKey());
    await arena.write.authorizeSession(
      [session.address, usd(25), usd(25), BigInt(lobbyOpen + 60)],
      { account: player.account },
    );
    const signature = await session.signTypedData({
      ...marketEntry,
      message: {
        player: player.account.address,
        market,
        opensAt: BigInt(lobbyOpen),
        isLong,
        amount: usd(25),
        nonce: 0n,
      },
    });
    await arena.write.enterMarketWithSession(
      [
        player.account.address,
        market,
        BigInt(lobbyOpen),
        isLong,
        usd(25),
        0n,
        signature,
      ],
      { account: relayer.account },
    );
  }
  const id = await arena.read.roundAt([market, BigInt(lobbyOpen)]);
  assert.equal(id, 2n);
  assert.equal(await arena.read.nextRoundId(), 3n);
  const round = await arena.read.rounds([id]);
  assert.equal(round[8], usd(25));
  assert.equal(round[9], usd(25));
  await testClient.setNextBlockTimestamp({ timestamp: BigInt(lobbyOpen) });
  await assert.rejects(
    arena.write.enterMarketWithSession(
      [
        alice.account.address,
        market,
        BigInt(lobbyOpen),
        true,
        usd(25),
        1n,
        '0x',
      ],
      { account: relayer.account },
    ),
  );
});

test('late winning cash-out grows smoothly with both price lead and elapsed time', async () => {
  const { arena, alice, oracle, testClient, opensAt } = await fixture();
  await arena.write.enter([1n, true, usd(25)], { account: alice.account });
  await testClient.setNextBlockTimestamp({ timestamp: BigInt(opensAt) });
  await arena.write.reportOpen([1n, 8400000n, BigInt(opensAt)], {
    account: oracle.account,
  });
  const values = [];
  for (const elapsed of [15, 25, 29]) {
    await testClient.setNextBlockTimestamp({
      timestamp: BigInt(opensAt + elapsed),
    });
    await arena.write.reportMark([1n, 8401680n, BigInt(opensAt + elapsed)], {
      account: oracle.account,
    });
    values.push(await arena.read.previewRetreat([1n, alice.account.address]));
  }
  assert.ok(values[0] < values[1] && values[1] < values[2]);
  assert.ok(values[1] > usd(43), `25-second payout was ${values[1]}`);
  assert.ok(values[2] < usd(49.25));
});

test('missed price marks permit full refunds', async () => {
  const { arena, alice, testClient, opensAt } = await fixture();
  await arena.write.enter([1n, true, usd(30)], { account: alice.account });
  await testClient.setNextBlockTimestamp({ timestamp: BigInt(opensAt + 6) });
  await arena.write.cancelUnpricedRound([1n]);
  await arena.write.claim([1n], { account: alice.account });
  assert.equal(await arena.read.credits([alice.account.address]), usd(100));
});

test('unfunded winning liabilities are rejected even when players have deposits', async () => {
  const { arena, alice } = await fixture();
  await arena.write.withdrawReserve([usd(200)]);
  await assert.rejects(
    arena.write.enter([1n, true, usd(30)], { account: alice.account }),
  );
  assert.equal(await arena.read.credits([alice.account.address]), usd(100));
});

test('exact closing tie pays 0.97x', async () => {
  const { arena, alice, oracle, testClient, opensAt } = await fixture();
  await arena.write.enter([1n, true, usd(30)], { account: alice.account });
  await testClient.setNextBlockTimestamp({ timestamp: BigInt(opensAt) });
  await arena.write.reportOpen([1n, 8400000n, BigInt(opensAt)], {
    account: oracle.account,
  });
  await testClient.setNextBlockTimestamp({ timestamp: BigInt(opensAt + 30) });
  await arena.write.reportClose([1n, 8400000n, BigInt(opensAt + 30)], {
    account: oracle.account,
  });
  await arena.write.claim([1n], { account: alice.account });
  assert.equal(await arena.read.credits([alice.account.address]), usd(99.1));
});
