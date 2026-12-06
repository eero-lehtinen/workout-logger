import type { MetricItem } from "@workout-logger/core";

/** A metric the Body view lists: it has measurements and isn't archived. */
export function isListed(metric: MetricItem): boolean {
  return metric.count > 0 && !metric.archived;
}

/** Other names a metric of the user's own may have for a built-in. */
const ALIASES: Record<string, readonly string[]> = {
  upper_arm: ["biceps", "bicep"],
};

/**
 * The metrics "Add metric" offers: every one not in `shown`. A built-in
 * without measurements is left out when a metric of the user's own has its
 * name or an alias of it, so an imported "Biceps" doesn't get "Upper arm"
 * as a twin.
 */
export function addableMetrics(
  metrics: readonly MetricItem[],
  shown: ReadonlySet<string>,
): MetricItem[] {
  const own = new Set(
    metrics
      .filter((m) => m.builtinKey === null)
      .map((m) => m.name.trim().toLowerCase()),
  );
  return metrics.filter(
    (m) =>
      !shown.has(m.id) &&
      !(
        m.builtinKey !== null &&
        m.count === 0 &&
        [m.name.trim().toLowerCase(), ...(ALIASES[m.builtinKey] ?? [])].some(
          (name) => own.has(name),
        )
      ),
  );
}
