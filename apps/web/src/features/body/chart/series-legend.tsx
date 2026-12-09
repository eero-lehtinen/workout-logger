import { Menu } from "@base-ui/react/menu";
import {
  type ChartViewItem,
  defaultSeriesMetric,
  MAX_VIEW_SERIES,
  type MetricItem,
  type ResolvedSeries,
  seriesKey,
  seriesMetrics,
  type ViewSeries,
} from "@workout-logger/core";
import { clsx } from "clsx";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Dumbbell,
  Plus,
  Ruler,
  Trash2,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { seriesColor, useChartTheme } from "../../../components/chart/theme.ts";
import type { MultiSeriesStats } from "../../../components/chart/types.ts";
import {
  menuItemClass,
  menuPopupClass,
} from "../../../components/more-menu.tsx";
import { Sheet } from "../../../components/sheet.tsx";
import { useCommand, useDbQuery } from "../../../db/react.tsx";
import { usePopupCollisionPadding } from "../../../lib/safe-area.ts";
import { ExercisePicker } from "../../exercises/picker.tsx";
import { metricLabel } from "../../history/metrics.ts";
import {
  defaultSmoothing,
  parseSmoothing,
  smoothingOptions,
} from "../smoothing.ts";
import { addableMetricSeries, seriesLabel, toViewSeries } from "./series.ts";

function Popup(props: { children: ReactNode }) {
  const collisionPadding = usePopupCollisionPadding();
  return (
    <Menu.Portal>
      {/* Above sheets and the full-screen chart (z-40), like Select. */}
      <Menu.Positioner
        className="z-50 outline-none"
        sideOffset={4}
        align="start"
        collisionPadding={collisionPadding}
      >
        <Menu.Popup className={menuPopupClass}>{props.children}</Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  );
}

function RadioItem(props: { value: string; label: string }) {
  return (
    <Menu.RadioItem value={props.value} closeOnClick className={menuItemClass}>
      <span className="flex w-[18px]">
        <Menu.RadioItemIndicator>
          <Check size={18} />
        </Menu.RadioItemIndicator>
      </span>
      {props.label}
    </Menu.RadioItem>
  );
}

const groupLabelClass = "px-3 pt-2 pb-1 text-xs font-medium text-ink-muted";

/**
 * The interactive legend below the combined chart: each series is one row with
 * its color, range (in Own scale), and trend rate; tapping opens its options.
 * Every change is saved to the view at once.
 */
export function SeriesLegend(props: {
  view: ChartViewItem;
  metrics: readonly MetricItem[];
  stats?: ReadonlyMap<string, MultiSeriesStats> | undefined;
  zoomed?: boolean | undefined;
}) {
  const { t } = useTranslation();
  const command = useCommand();
  const { view } = props;
  const [adding, setAdding] = useState<"metric" | "exercise" | null>(null);
  const exercises = useDbQuery("exercises");
  const save = (series: ViewSeries[]) =>
    command("updateChartView", { viewId: view.id, series });
  const stored = view.series.map(toViewSeries);
  const change = (key: string, patch: (s: ResolvedSeries) => ViewSeries) =>
    save(
      view.series.map((s) =>
        seriesKey(s) === key ? patch(s) : toViewSeries(s),
      ),
    );
  const full = view.series.length >= MAX_VIEW_SERIES;
  const addable = addableMetricSeries(props.metrics, view.series);
  const hasStats = view.series.some((s) => {
    const stat = props.stats?.get(seriesKey(s));
    return Boolean(stat?.range || stat?.trend);
  });

  return (
    <div className="pt-2">
      {props.zoomed && hasStats && (
        <p className="pb-1 text-xs text-ink-muted">
          {t("ui.chart.shownRangeNote")}
        </p>
      )}
      <div className="overflow-hidden rounded-2xl bg-raised ring-1 ring-rule">
        {view.series.length > 0 && (
          <ul
            aria-label={t("body.chart.series")}
            className="dividers flex flex-col"
          >
            {view.series.map((s, i) => {
              const key = seriesKey(s);
              return (
                <li key={key} className="min-w-0">
                  <SeriesRow
                    series={s}
                    index={i}
                    stat={props.stats?.get(key)}
                    taken={view.series}
                    onChange={(patch) => change(key, patch)}
                    onRemove={() =>
                      save(
                        view.series
                          .filter((other) => other !== s)
                          .map(toViewSeries),
                      )
                    }
                  />
                </li>
              );
            })}
          </ul>
        )}
        {!full ? (
          <div
            className={clsx(view.series.length > 0 && "border-t border-rule")}
          >
            <Menu.Root>
              <Menu.Trigger className="flex h-10 w-full items-center justify-center gap-1.5 text-sm font-medium text-ink-muted outline-none select-none hover:bg-surface hover:text-ink focus-visible:bg-surface focus-visible:text-ink data-popup-open:bg-surface data-popup-open:text-ink">
                <Plus size={16} aria-hidden />
                {t("body.chart.add")}
              </Menu.Trigger>
              <Popup>
                <Menu.Item
                  className={menuItemClass}
                  onClick={() => setAdding("metric")}
                >
                  <Ruler size={18} className="text-ink-muted" aria-hidden />
                  {t("body.chart.addMetric")}
                </Menu.Item>
                <Menu.Item
                  className={menuItemClass}
                  onClick={() => setAdding("exercise")}
                >
                  <Dumbbell size={18} className="text-ink-muted" aria-hidden />
                  {t("body.chart.addExercise")}
                </Menu.Item>
              </Popup>
            </Menu.Root>
          </div>
        ) : (
          <p className="border-t border-rule px-3 py-2 text-center text-xs text-ink-muted">
            {t("body.chart.full", { count: MAX_VIEW_SERIES })}
          </p>
        )}
      </div>
      <Sheet
        open={adding === "metric"}
        onOpenChange={(open) => !open && setAdding(null)}
        title={t("body.chart.pickMetric")}
      >
        {addable.length === 0 ? (
          <p className="px-4 py-8 text-center text-[0.9375rem] text-ink-muted">
            {t("body.chart.noMetrics")}
          </p>
        ) : (
          <ul className="dividers flex flex-col py-1">
            {addable.map(({ ref, metric, label }) => (
              <li key={seriesKey(ref)}>
                <button
                  type="button"
                  className="flex min-h-12 w-full items-center px-4 text-left font-medium hover:bg-surface"
                  onClick={async () => {
                    setAdding(null);
                    await save([
                      ...stored,
                      { ...ref, smoothing: defaultSmoothing(metric) },
                    ]);
                  }}
                >
                  {label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
      <ExercisePicker
        open={adding === "exercise"}
        onOpenChange={(open) => !open && setAdding(null)}
        title={t("body.chart.pickExercise")}
        onPick={async (exerciseId) => {
          setAdding(null);
          const exercise = exercises.find((e) => e.id === exerciseId);
          if (!exercise) return;
          // One the view has already gets its next unused value, if any.
          const used = new Set(view.series.map(seriesKey));
          const metric = [
            defaultSeriesMetric(exercise.type),
            ...seriesMetrics(exercise.type),
          ].find(
            (m) =>
              !used.has(seriesKey({ kind: "exercise", exerciseId, metric: m })),
          );
          if (!metric) return;
          await save([
            ...stored,
            { kind: "exercise", exerciseId, metric, smoothing: 0 },
          ]);
        }}
      />
    </div>
  );
}

/**
 * Slim summary bar at the bottom of the full-screen chart; tapping expands
 * the full interactive legend in place so the plot keeps most of the screen.
 */
export function FullScreenLegend(props: {
  view: ChartViewItem;
  metrics: readonly MetricItem[];
  stats: ReadonlyMap<string, MultiSeriesStats>;
  zoomed: boolean;
}) {
  const { t } = useTranslation();
  const theme = useChartTheme();
  const [expanded, setExpanded] = useState(false);
  const { view, stats } = props;
  const withTrends = view.series.flatMap((s, index) => {
    const trend = stats.get(seriesKey(s))?.trend;
    return trend ? [{ key: seriesKey(s), index, text: trend }] : [];
  });
  const summaryItems =
    withTrends.length > 0
      ? withTrends
      : view.series.map((s, index) => ({
          key: seriesKey(s),
          index,
          text: seriesLabel(s),
        }));

  return (
    <div className="flex shrink-0 flex-col gap-2 pt-2">
      {expanded && (
        <div className="max-h-[45dvh] overflow-y-auto">
          <SeriesLegend
            view={view}
            metrics={props.metrics}
            stats={stats}
            zoomed={props.zoomed}
          />
        </div>
      )}
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((was) => !was)}
        className="flex min-h-10 w-full items-center gap-2 rounded-xl bg-raised px-3 text-left text-xs ring-1 ring-rule outline-none select-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-ink"
      >
        <span className="tabular flex min-w-0 flex-1 items-center gap-3 overflow-hidden whitespace-nowrap text-ink-muted">
          {summaryItems.map((item) => (
            <span
              key={item.key}
              className="inline-flex shrink-0 items-center gap-1.5"
            >
              <span
                aria-hidden
                className="size-2 shrink-0 rounded-full"
                style={{ background: theme.colors[seriesColor(item.index)] }}
              />
              <span className="font-medium text-ink">{item.text}</span>
            </span>
          ))}
        </span>
        <span className="flex shrink-0 items-center gap-1 font-medium text-ink-muted">
          {t("body.chart.seriesCount", { count: view.series.length })}
          {expanded ? (
            <ChevronDown size={15} aria-hidden />
          ) : (
            <ChevronUp size={15} aria-hidden />
          )}
        </span>
      </button>
    </div>
  );
}

function SeriesRow(props: {
  series: ResolvedSeries;
  index: number;
  stat: MultiSeriesStats | undefined;
  taken: readonly ResolvedSeries[];
  onChange: (patch: (s: ResolvedSeries) => ViewSeries) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const theme = useChartTheme();
  const { series: s, stat } = props;
  const label = seriesLabel(s);
  const taken = new Set(props.taken.map(seriesKey));
  const values =
    s.kind === "exercise"
      ? seriesMetrics(s.exerciseType).filter(
          (m) => m === s.metric || !taken.has(seriesKey({ ...s, metric: m })),
        )
      : [];
  return (
    <Menu.Root>
      <Menu.Trigger className="flex min-h-11 w-full items-center gap-2.5 px-3 py-2 text-left text-sm outline-none select-none hover:bg-surface focus-visible:bg-surface data-popup-open:bg-surface">
        <span
          aria-hidden
          className="size-2.5 shrink-0 rounded-full"
          style={{ background: theme.colors[seriesColor(props.index)] }}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-ink">{label}</span>
          {stat?.range && (
            <span className="tabular block truncate text-xs text-ink-muted sm:hidden">
              {stat.range}
            </span>
          )}
        </span>
        {(stat?.range || stat?.trend) && (
          <span className="tabular flex shrink-0 items-baseline gap-3">
            {stat.range && (
              <span className="hidden text-xs text-ink-muted sm:inline">
                {stat.range}
              </span>
            )}
            {stat.trend && (
              <span className="text-xs font-semibold text-ink sm:text-sm">
                {stat.trend}
              </span>
            )}
          </span>
        )}
        <ChevronDown
          size={15}
          className="shrink-0 text-ink-muted"
          aria-hidden
        />
      </Menu.Trigger>
      <Popup>
        <Menu.Group>
          <Menu.GroupLabel className={groupLabelClass}>
            {t("body.smoothing.label")}
          </Menu.GroupLabel>
          <Menu.RadioGroup
            value={String(s.smoothing)}
            onValueChange={(value) =>
              props.onChange((old) => ({
                ...toViewSeries(old),
                smoothing: parseSmoothing(String(value)),
              }))
            }
          >
            {smoothingOptions().map((o) => (
              <RadioItem key={o.value} value={o.value} label={o.label} />
            ))}
          </Menu.RadioGroup>
        </Menu.Group>
        {s.kind === "exercise" && values.length > 1 && (
          <Menu.Group>
            <Menu.GroupLabel className={groupLabelClass}>
              {t("body.chart.exerciseMetric")}
            </Menu.GroupLabel>
            <Menu.RadioGroup
              value={s.metric}
              onValueChange={(value) =>
                props.onChange((old) => {
                  const stored = toViewSeries(old);
                  const metric = values.find((m) => m === value);
                  return stored.kind === "exercise" && metric
                    ? { ...stored, metric }
                    : stored;
                })
              }
            >
              {values.map((m) => (
                <RadioItem key={m} value={m} label={metricLabel(m)} />
              ))}
            </Menu.RadioGroup>
          </Menu.Group>
        )}
        <Menu.Separator className="my-1 h-px bg-rule" />
        <Menu.Item
          className={clsx(menuItemClass, "text-danger")}
          onClick={props.onRemove}
        >
          <Trash2 size={18} aria-hidden />
          {t("body.chart.remove")}
        </Menu.Item>
      </Popup>
    </Menu.Root>
  );
}
