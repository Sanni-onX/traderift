export function captureBoundaries(round, quote) {
  for (const [deadline, key] of [
    [round.opensAt, 'opening'],
    [round.closesAt, 'closing'],
  ]) {
    if (
      !round[key] &&
      (quote.sampledAt ?? quote.observedAt) >= deadline &&
      quote.observedAt <= deadline + 2
    )
      round[key] = quote;
  }
}

export function nextFundedOpen(now) {
  return Math.ceil((now + 6) / 40) * 40 + 10;
}

export function operatorAction(round, now) {
  if (round.cancelled || round.closePrice) return 'done';
  if ((!round.openPrice && now > round.opensAt + 5) || now > round.closesAt + 5)
    return 'cancel';
  if (now < round.opensAt) return 'wait';
  if (!round.openPrice) return round.opening ? 'open' : 'wait';
  if (now >= round.closesAt) return round.closing ? 'close' : 'wait';
  // Leave the submission lane clear approaching a closing boundary.
  return now < round.closesAt - 3 ? 'mark' : 'wait';
}
// Fixed ceilings avoid gas estimation in the two-second observation window.
export const OPERATOR_GAS = {
  createRound: 250000n,
  reportOpen: 100000n,
  reportMark: 65000n,
  reportClose: 65000n,
  cancelUnpricedRound: 60000n,
};
export const ROUND_GAS_BUDGET =
  OPERATOR_GAS.createRound +
  OPERATOR_GAS.reportOpen +
  OPERATOR_GAS.reportMark * 27n +
  OPERATOR_GAS.reportClose +
  OPERATOR_GAS.cancelUnpricedRound;
