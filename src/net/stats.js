/** Value at quantile q (0 to 1) using the nearest-rank method, or null with no samples. */
export function quantile(values, q) {
  if (!values.length) return null;
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
}

export const TARGETS = Object.freeze({ go: { median: 150, p95: 220 }, adapt: { median: 300, p95: 400 }, stallMs: 500, stallsPerMinute: 1 });

/** Turns a link summary into go, adapt, stop, or null while there is too little data. */
export function verdict({ samples, seconds, median, p95, stalls }) {
  if (samples < 200 || seconds < 20) return null;
  if (stalls >= 2 && stalls / (seconds / 60) >= TARGETS.stallsPerMinute) return "stop";
  if (median <= TARGETS.go.median && p95 <= TARGETS.go.p95) return "go";
  if (median <= TARGETS.adapt.median && p95 <= TARGETS.adapt.p95) return "adapt";
  return "stop";
}

/** The weakest link decides, because everyone plays in the same match. */
export function worstVerdict(verdicts) {
  if (!verdicts.length || verdicts.includes(null)) return null;
  return ["stop", "adapt", "go"].find((level) => verdicts.includes(level));
}
