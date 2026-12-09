import type {
  ChartMode,
  ChartViewItem,
  MetricItem,
} from "@workout-logger/core";
import {
  ArrowUpDown,
  Copy,
  Maximize2,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, IconButton } from "../../../components/button.tsx";
import {
  type ChartHeight,
  type ChartResize,
  MultiTimeChart,
  useChartHeight,
  useStackedChartHeight,
} from "../../../components/chart/index.tsx";
import { MoreMenu } from "../../../components/more-menu.tsx";
import { ResponsiveSegmented } from "../../../components/segmented.tsx";
import { Select } from "../../../components/select.tsx";
import { FullScreen } from "../../../components/sheet.tsx";
import { useCommand, useDbQuery } from "../../../db/react.tsx";
import { usePreference } from "../../../lib/preference.ts";
import type { Period, PeriodValue } from "../../history/period.ts";
import { PeriodPicker } from "../../history/period-picker.tsx";
import { formatDay, formatDayTime, useDisplayUnits } from "../values.ts";
import {
  chartSeries,
  formatPercent,
  formatPercentTrend,
  seriesRefs,
  VIEW_PREFERENCE,
} from "./series.ts";
import { FullScreenLegend, SeriesLegend } from "./series-legend.tsx";
import { ReorderViewsSheet, ViewNameSheet } from "./view-sheets.tsx";

const NEW_VIEW = "new";

type Dialog = "new" | "rename" | "reorder" | "full" | null;

/**
 * The saved charts of measurements and lifts: a view at a time, picked from
 * a list that this device remembers its place in.
 */
export function CombinedChart(props: {
  metrics: readonly MetricItem[];
  /** The start of the period; null for all time. */
  from: number | null;
  period: Period;
  onPeriodChange: (value: PeriodValue) => void;
}) {
  const { t } = useTranslation();
  const command = useCommand();
  const views = useDbQuery("chartViews");
  const [viewId, setViewId] = usePreference(
    VIEW_PREFERENCE,
    views.map((v) => v.id),
    views[0]?.id ?? "",
  );
  const view = views.find((v) => v.id === viewId);
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = (open: boolean) => !open && setDialog(null);

  const sheets = (
    <>
      <ViewNameSheet
        view={dialog === "rename" ? view : undefined}
        open={dialog === "new" || dialog === "rename"}
        onOpenChange={close}
        onCreated={setViewId}
      />
      <ReorderViewsSheet
        views={views}
        open={dialog === "reorder"}
        onOpenChange={close}
      />
    </>
  );

  const singleHeight = useChartHeight("body", { narrow: 300, wide: 360 });
  const stackedFallback = useStackedChartHeight(
    "body-stacked",
    view?.series.length ?? 1,
  );

  if (!view) {
    return (
      <section className="px-4 pb-8 lg:px-0">
        <div className="flex flex-col items-start gap-3 rounded-2xl bg-raised p-4">
          <p className="text-[0.9375rem] text-ink-muted">
            {t("body.chart.intro")}
          </p>
          <Button onClick={() => setDialog("new")}>
            <Plus size={17} />
            {t("body.chart.newView")}
          </Button>
        </div>
        {sheets}
      </section>
    );
  }

  const modeOptions = [
    { value: "stacked", label: t("body.chart.stacked") },
    { value: "scaled", label: t("body.chart.scaled") },
    { value: "overlay", label: t("body.chart.overlay") },
  ] as const satisfies readonly { value: ChartMode; label: string }[];

  const onModeChange = (mode: ChartMode) =>
    command("updateChartView", { viewId: view.id, mode });

  const viewSelect = (
    <Select
      // A new list gets a new Select: the old one answers a removed
      // option by choosing the one that took its place.
      key={views.map((v) => v.id).join()}
      label={t("body.chart.view")}
      size="sm"
      shrink
      value={view.id}
      onChange={(value) =>
        value === NEW_VIEW ? setDialog("new") : setViewId(value)
      }
      options={[
        ...views.map((v) => ({ value: v.id, label: v.name })),
        { value: NEW_VIEW, label: t("body.chart.newView") },
      ]}
      className="max-w-[12rem]"
    />
  );

  const fallback =
    view.mode === "stacked" ? stackedFallback.height : singleHeight.height;
  const chart = (fill?: boolean) => (
    <Suspense
      fallback={
        <div
          className={fill ? "min-h-0 flex-1" : undefined}
          style={fill ? undefined : { height: fallback }}
        />
      }
    >
      <ViewChart
        view={view}
        metrics={props.metrics}
        from={props.from}
        fill={Boolean(fill)}
        singleHeight={singleHeight}
      />
    </Suspense>
  );

  return (
    <section className="pb-8">
      <h2 className="sr-only">{t("body.chart.title")}</h2>
      <div className="flex flex-col gap-2 px-4 lg:px-0">
        <div className="@container flex items-center gap-1.5 sm:gap-2">
          {viewSelect}
          <ResponsiveSegmented
            label={t("body.chart.mode")}
            value={view.mode}
            onChange={onModeChange}
            options={modeOptions}
            minWidth="34rem"
            className="shrink-0 @[34rem]:order-2 @[34rem]:ml-auto"
          />
          <div className="ml-auto flex shrink-0 items-center @[34rem]:order-1 @[34rem]:ml-0">
            <MoreMenu
              label={t("body.chart.viewMenu")}
              items={[
                {
                  label: t("body.chart.rename"),
                  icon: <Pencil size={18} />,
                  onClick: () => setDialog("rename"),
                },
                {
                  label: t("body.chart.duplicate"),
                  icon: <Copy size={18} />,
                  onClick: async () => {
                    const id = await command("duplicateChartView", {
                      viewId: view.id,
                      name: t("body.chart.copyOf", { name: view.name }),
                    });
                    if (id) setViewId(id);
                  },
                },
                ...(views.length > 1
                  ? [
                      {
                        label: t("body.chart.reorder"),
                        icon: <ArrowUpDown size={18} />,
                        onClick: () => setDialog("reorder"),
                      },
                    ]
                  : []),
                {
                  label: t("body.chart.delete"),
                  icon: <Trash2 size={18} />,
                  danger: true,
                  onClick: async () => {
                    const index = views.indexOf(view);
                    const neighbour = views[index + 1] ?? views[index - 1];
                    await command(
                      "deleteChartView",
                      { viewId: view.id },
                      {
                        undoLabel: t("body.chart.deleted", { name: view.name }),
                      },
                    );
                    if (neighbour) setViewId(neighbour.id);
                  },
                },
              ]}
            />
          </div>
          <IconButton
            className="shrink-0 @[34rem]:order-3"
            label={t("body.chart.fullScreen")}
            onClick={() => setDialog("full")}
          >
            <Maximize2 size={19} />
          </IconButton>
        </div>
        <div>{chart()}</div>
      </div>
      <FullScreen
        open={dialog === "full"}
        onOpenChange={close}
        title={view.name}
        header={
          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
            {viewSelect}
            <ResponsiveSegmented
              label={t("body.chart.mode")}
              value={view.mode}
              onChange={onModeChange}
              options={modeOptions}
              minWidth="34rem"
              shrink
              className="@[34rem]:ml-auto @[34rem]:shrink-0"
            />
            <PeriodPicker
              period={props.period}
              onChange={props.onPeriodChange}
              row="fullScreen"
              className="shrink-0"
            />
          </div>
        }
      >
        <div className="flex min-h-0 flex-1 flex-col px-4 pt-2 pb-3 lg:px-8">
          {chart(true)}
        </div>
      </FullScreen>
      {sheets}
    </section>
  );
}

function ViewChart(props: {
  view: ChartViewItem;
  metrics: readonly MetricItem[];
  from: number | null;
  fill: boolean;
  singleHeight: { height: number; resize: ChartResize };
}) {
  const { t } = useTranslation();
  const units = useDisplayUnits();
  const { view } = props;
  const data = useDbQuery("seriesPoints", { series: seriesRefs(view) });
  const series = chartSeries(view, data, units, props.from);
  const activeCount = series.filter((s) => s.points.length > 0).length;
  const stacked = useStackedChartHeight("body-stacked", activeCount);
  if (activeCount === 0) {
    return (
      <>
        <p
          className={
            props.fill
              ? "flex min-h-0 flex-1 items-center justify-center text-center text-[0.9375rem] text-ink-muted"
              : "py-8 text-center text-[0.9375rem] text-ink-muted"
          }
        >
          {view.series.length === 0
            ? t("body.chart.noSeries")
            : t("body.chart.noData")}
        </p>
        <SeriesLegend view={view} metrics={props.metrics} />
      </>
    );
  }
  const sized = view.mode === "stacked" ? stacked : props.singleHeight;
  const height: ChartHeight = props.fill ? "fill" : sized.height;
  return (
    <MultiTimeChart
      label={t("body.chart.label", { name: view.name })}
      mode={view.mode}
      series={series}
      formatTime={formatDayTime}
      formatDay={formatDay}
      formatPercent={formatPercent}
      formatPercentTrend={formatPercentTrend}
      height={height}
      {...(!props.fill && { resize: sized.resize })}
      renderFooter={({ stats, zoomed }) =>
        props.fill ? (
          <FullScreenLegend
            view={view}
            metrics={props.metrics}
            stats={stats}
            zoomed={zoomed}
          />
        ) : (
          <SeriesLegend
            view={view}
            metrics={props.metrics}
            stats={stats}
            zoomed={zoomed}
          />
        )
      }
    />
  );
}
