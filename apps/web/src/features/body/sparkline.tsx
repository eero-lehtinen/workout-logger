import type { SeriesPoint } from "@workout-logger/core";

const WIDTH = 72;
const HEIGHT = 28;
const PAD = 2;

/**
 * A metric's values over the period as bare lines, one per side, on a shared
 * scale. A side with a single value is a dot.
 */
export function Sparkline(props: {
  series: readonly (readonly SeriesPoint[])[];
  from: number;
  to: number;
  label: string;
}) {
  const all = props.series.flat();
  if (all.length === 0) return null;
  const min = Math.min(...all.map((p) => p.value));
  const max = Math.max(...all.map((p) => p.value));
  const start = Math.max(props.from, Math.min(...all.map((p) => p.at)));
  const span = Math.max(props.to - start, 1);
  const x = (at: number) => PAD + ((at - start) / span) * (WIDTH - 2 * PAD);
  const y = (value: number) =>
    max === min
      ? HEIGHT / 2
      : PAD + (1 - (value - min) / (max - min)) * (HEIGHT - 2 * PAD);
  return (
    <svg
      role="img"
      aria-label={props.label}
      width={WIDTH}
      height={HEIGHT}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="shrink-0 text-ink"
    >
      {props.series.map((points, i) => {
        const first = points[0];
        if (!first) return null;
        const opacity = i === 0 ? 0.9 : 0.45;
        return points.length === 1 ? (
          <circle
            // biome-ignore lint/suspicious/noArrayIndexKey: the sides keep their order
            key={i}
            cx={x(first.at)}
            cy={y(first.value)}
            r={2}
            fill="currentColor"
            opacity={opacity}
          />
        ) : (
          <polyline
            // biome-ignore lint/suspicious/noArrayIndexKey: the sides keep their order
            key={i}
            points={points
              .map((p) => `${x(p.at).toFixed(1)},${y(p.value).toFixed(1)}`)
              .join(" ")}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            strokeLinejoin="round"
            strokeLinecap="round"
            opacity={opacity}
          />
        );
      })}
    </svg>
  );
}
