import { Trade, matchKey } from "../data/types.js";

/** Find a trade by its join-us label, slug or a common alias. Undefined when nothing matches. */
export function resolveTrade(trades: Trade[], input: string): Trade | undefined {
  const key = matchKey(input);
  if (!key) return undefined;
  return trades.find((t) => names(t).some((v) => matchKey(v) === key));
}

const names = (t: Trade) => [t.label, t.slug, ...t.aliases];

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

/**
 * Likely trades for input that didn't match: close spellings first ("electrican"),
 * then trades sharing a word ("window fitting"), else every trade.
 * Suggestions are never used to answer automatically; the caller asks again.
 */
export function suggestTrades(trades: Trade[], input: string): string[] {
  const key = matchKey(input);
  const close = trades.filter((t) =>
    names(t).some((v) => {
      const k = matchKey(v);
      return editDistance(k, key) <= Math.max(1, Math.floor(k.length / 4));
    }),
  );
  if (close.length) return close.map((t) => t.label);
  const words = key.split("-").filter((w) => w.length > 2);
  const hits = trades.filter((t) => names(t).some((v) => words.some((w) => matchKey(v).includes(w))));
  return (hits.length ? hits : trades).map((t) => t.label);
}
