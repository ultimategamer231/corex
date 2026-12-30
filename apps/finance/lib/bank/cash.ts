// The notes and coins people count, in the smallest unit, the largest first. A currency that is not here is
// counted as one amount.
const PIECES: Record<string, number[]> = {
  USD: [10_000, 5000, 2000, 1000, 500, 200, 100, 25, 10, 5, 1],
  LRD: [100_000, 50_000, 10_000, 5000, 2000, 1000, 500],
  EUR: [20_000, 10_000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1],
  GBP: [5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1],
  GHS: [20_000, 10_000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5],
  NGN: [100_000, 50_000, 20_000, 10_000, 5000, 2000, 1000, 500],
  SLE: [2000, 1000, 500, 200, 100],
  XOF: [10_000, 5000, 2000, 1000, 500, 250, 200, 100, 50, 25, 10, 5],
};
export const piecesOf = (currency: string): number[] => PIECES[currency] ?? [];
