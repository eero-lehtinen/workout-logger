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
  Dumbbell,
  Plus,
  Ruler,
  Trash2,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { seriesColor, useChartTheme } from "../../../components/chart/theme.ts";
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

const chipClass =
  "inline-flex h-9 max-w-full min-w-0 items-center gap-1.5 rounded-full bg-raised pr-2 pl-3 text-sm font-medium text-ink ring-1 ring-rule outline-none select-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-ink data-popup-open:bg-surface";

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
 * The series of a view, each a chip in its chart color that opens its
 * options, and "Add". Every change is saved to the view at once.
 */
export function SeriesChips(props: {
  view: ChartViewItem;
  metrics: readonly MetricItem[];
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

  return (
    <>
      <ul
        aria-label={t("body.chart.series")}
        className="flex flex-wrap items-center gap-2"
      >
        {view.series.map((s, i) => (
          <li key={seriesKey(s)} className="min-w-0">
            <SeriesChip
              series={s}
              index={i}
              taken={view.series}
              onChange={(patch) => change(seriesKey(s), patch)}
              onRemove={() =>
                save(
                  view.series.filter((other) => other !== s).map(toViewSeries),
                )
              }
            />
          </li>
        ))}
        {!full && (
          <li>
            <Menu.Root>
              <Menu.Trigger className={clsx(chipClass, "pl-2.5 pr-3")}>
                <Plus size={16} />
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
          </li>
        )}
      </ul>
      {full && (
        <p className="pt-1.5 text-sm text-ink-muted">
          {t("body.chart.full", { count: MAX_VIEW_SERIES })}
        </p>
      )}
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
    </>
  );
}

function SeriesChip(props: {
  series: ResolvedSeries;
  index: number;
  taken: readonly ResolvedSeries[];
  onChange: (patch: (s: ResolvedSeries) => ViewSeries) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const theme = useChartTheme();
  const { series: s } = props;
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
      <Menu.Trigger
        aria-label={t("body.chart.seriesMenu", { name: label })}
        className={chipClass}
      >
        <span
          aria-hidden
          className="size-2.5 shrink-0 rounded-full"
          style={{ background: theme.colors[seriesColor(props.index)] }}
        />
        <span className="truncate">{label}</span>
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
