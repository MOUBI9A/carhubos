/** Round axis steps: 0 / 10,000 / 20,000 … never 0 / 8,437 / 16,874. */
export function niceTicks(max: number, count = 4, whole = false): number[] {
  if (!(max > 0)) return [0, 1];
  const rough = max / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough && (!whole || Number.isInteger(s))) ?? 10 * power;
  const ticks: number[] = [];
  for (let v = 0; v < max + step * 0.999; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return ticks;
}

/** How many labels to skip so that they never touch. */
export function labelStep(count: number, slot: number, labelWidth: number): number {
  return Math.max(1, Math.ceil(labelWidth / Math.max(slot, 1)));
}
