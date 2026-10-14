import assert from 'node:assert/strict';
import { test } from 'node:test';
import { network } from 'hardhat';
import { parseUnits, stringToHex } from 'viem';

const usd = (n: number) => parseUnits(String(n), 6);
async function fixture() {
  const { viem } = await network.create();
  const [owner, oracle, alice, nextOwner] = await viem.getWalletClients();
  const token = await viem.deployContract('MockUSD');
  const arena = await viem.deployContract('TradeRiftMainnetArena', [
    token.address,
    oracle.account.address,
    owner.account.address,
    usd(25),
    usd(49.25),
  ]);
  await token.write.mint([owner.account.address, usd(200)]);
  await token.write.transfer([arena.address, usd(100)]);
  await token.write.mint([alice.account.address, usd(100)]);
  await token.write.approve([arena.address, usd(100)], {
    account: alice.account,
  });
  await arena.write.setEntriesPaused([false]);
  await arena.write.deposit([usd(100)], { account: alice.account });
  await arena.write.setEntriesPaused([true]);
  const client = await viem.getPublicClient();
  const clock = await viem.getTestClient();
  const opensAt = (await client.getBlock()).timestamp + 100n;
  await arena.write.createRound([stringToHex('BTC', { size: 32 }), opensAt]);
  await arena.write.createRound([stringToHex('ETH', { size: 32 }), opensAt]);
  return { arena, token, owner, oracle, alice, nextOwner, clock, opensAt };
}

test('mainnet refuses deposits while paused or without a payout reserve', async () => {
  const { arena, token, owner } = await fixture();
  await token.write.approve([arena.address, usd(100)]);
  await assert.rejects(arena.write.deposit([usd(1)]));
  await arena.write.withdrawReserve([usd(100)]);
  await arena.write.setEntriesPaused([false]);
  await assert.rejects(arena.write.deposit([usd(1)]));
  assert.equal(await arena.read.credits([owner.account.address]), 0n);
  await token.write.transfer([arena.address, usd(24.25)]);
  await arena.write.deposit([usd(1)]);
  assert.equal(await arena.read.credits([owner.account.address]), usd(1));
});
test('mainnet starts paused and withdrawals remain possible', async () => {
  const { arena, alice } = await fixture();
  assert.equal(await arena.read.entriesPaused(), true);
  await assert.rejects(
    arena.write.enter([1n, true, usd(10)], { account: alice.account }),
  );
  await arena.write.withdraw([usd(100)], { account: alice.account });
  assert.equal(await arena.read.credits([alice.account.address]), 0n);
});
test('stake and aggregate reserved payout caps reject entries without taking funds', async () => {
  const { arena, alice } = await fixture();
  await arena.write.setEntriesPaused([false]);
  await assert.rejects(
    arena.write.enter([1n, true, usd(26)], { account: alice.account }),
  );
  await arena.write.enter([1n, true, usd(25)], { account: alice.account });
  await assert.rejects(
    arena.write.enter([2n, true, usd(1)], { account: alice.account }),
  );
  assert.equal(await arena.read.credits([alice.account.address]), usd(75));
  assert.equal(await arena.read.reserved(), usd(49.25));
});
test('pausing new entries preserves settlement, claims and withdrawals', async () => {
  const { arena, alice, oracle, clock, opensAt } = await fixture();
  await arena.write.setEntriesPaused([false]);
  await arena.write.enter([1n, true, usd(25)], { account: alice.account });
  await arena.write.setEntriesPaused([true]);
  await clock.setNextBlockTimestamp({ timestamp: opensAt });
  await arena.write.reportOpen([1n, 100000000n, opensAt], {
    account: oracle.account,
  });
  await clock.setNextBlockTimestamp({ timestamp: opensAt + 30n });
  await arena.write.reportClose([1n, 100000001n, opensAt + 30n], {
    account: oracle.account,
  });
  await arena.write.claim([1n], { account: alice.account });
  assert.equal(await arena.read.credits([alice.account.address]), usd(124.25));
  await arena.write.withdraw([usd(124.25)], { account: alice.account });
});
test('ownership requires acceptance and oracle rotation requires paused entries', async () => {
  const { arena, owner, oracle, alice, nextOwner } = await fixture();
  await assert.rejects(
    arena.write.setEntriesPaused([false], { account: alice.account }),
  );
  await arena.write.transferOwnership([nextOwner.account.address]);
  assert.equal(
    (await arena.read.owner()).toLowerCase(),
    owner.account.address.toLowerCase(),
  );
  await assert.rejects(arena.write.acceptOwnership({ account: alice.account }));
  await arena.write.acceptOwnership({ account: nextOwner.account });
  await assert.rejects(
    arena.write.setOracle([alice.account.address], { account: owner.account }),
  );
  await arena.write.setEntriesPaused([false], { account: nextOwner.account });
  await assert.rejects(
    arena.write.setOracle([alice.account.address], {
      account: nextOwner.account,
    }),
  );
  await arena.write.setEntriesPaused([true], { account: nextOwner.account });
  await arena.write.setOracle([alice.account.address], {
    account: nextOwner.account,
  });
  assert.equal(
    (await arena.read.oracle()).toLowerCase(),
    alice.account.address.toLowerCase(),
  );
});
