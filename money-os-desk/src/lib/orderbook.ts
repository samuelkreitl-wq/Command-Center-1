/**
 * A Kalshi binary book quotes bids. The ask on one side is one minus the
 * best bid on the other, in dollars, rounded to four decimals.
 */
export function impliedAskFromBid(bid: number): number {
  if (!(bid > 0)) return 0;
  return Math.round((1 - bid) * 10000) / 10000;
}
