import { getRouteApi } from "@tanstack/react-router";
import {
  changeOver,
  type DisplayUnits,
  type MeasurementItem,
  type MeasurementSide,
  type MeasurementSource,
  type MetricDetail,
  metricDisplayUnit,
} from "@workout-logger/core";
import {
  FileDown,
  HeartPulse,
  type LucideIcon,
  Pencil,
  PenLine,
  Plus,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, IconButton } from "../../components/button.tsx";
import {
  TimeChart,
  type TimeSeries,
  useChartHeight,
} from "../../components/chart/index.tsx";
import { seriesColor } from "../../components/chart/theme.ts";
import { DAYS_PER_MONTH } from "../../components/chart/trend.ts";
import { SectionHeading } from "../../components/headings.tsx";
import { listClass, rowClass } from "../../components/list.ts";
import { Empty, PageHeader, Screen } from "../../components/page.tsx";
import { Segmented } from "../../components/segmented.tsx";
import { Select } from "../../components/select.tsx";
import { useDbQuery } from "../../db/react.tsx";
import { i18n } from "../../i18n/index.ts";
import { usePreference } from "../../lib/preference.ts";
import { periodOptions } from "../history/period.ts";
import { usePeriodFrom } from "./body-page.tsx";
import { EditMetricSheet } from "./edit-metric-sheet.tsx";
import { LogSheet } from "./log-sheet.tsx";
import { MeasurementSheet } from "./measurement-sheet.tsx";
import {
  defaultSmoothing,
  parseSmoothing,
  smoothedFrom,
  smoothingOptions,
} from "./smoothing.ts";
import {
  formatChange,
  formatDay,
  formatDayTime,
  formatValue,
  formatValueWithUnit,
  sideName,
  sideShort,
  useDisplayUnits,
  withSide,
} from "./values.ts";

const route = getRouteApi("/history_/body_/$metricId");

const back = () => ({
  to: "/history/body" as const,
  label: i18n.t("body.metric.back"),
});

const PAGE = 30;

export function MetricPage() {
  const { t } = useTranslation();
  const { metricId } = route.useParams();
  const detail = useDbQuery("metricDetail", { metricId });
  if (!detail) {
    return (
      <Screen
        header={<PageHeader title={t("body.metric.title")} back={back()} />}
        scrollId="metric-deleted"
      >
        <Empty>{t("body.metric.deleted")}</Empty>
      </Screen>
    );
  }
  return <Metric detail={detail} />;
}

type Side = MeasurementSide | null;

/** The metric's series, oldest first: one per side that has values. */
function sideSeries(detail: MetricDetail, from: number | null) {
  const order: Side[] = detail.metric.sided ? ["left", "right", null] : [null];
  const oldestFirst = [...detail.measurements].reverse();
  return order.flatMap((side) => {
    const all = oldestFirst.filter(
      (m) => !detail.metric.sided || m.side === side,
    );
    const points = all.filter((m) => from === null || m.at >= from);
    // `all` also has the values before the period, which smoothing averages.
    return points.length > 0 ? [{ side, points, all }] : [];
  });
}

function Metric(props: { detail: MetricDetail }) {
  const { t } = useTranslation();
  const { metric, measurements } = props.detail;
  const units = useDisplayUnits();
  const { period, setPeriod, from } = usePeriodFrom();
  const [sheet, setSheet] = useState<"log" | "edit" | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const series = sideSeries(props.detail, from);
  const inPeriod = measurements.filter((m) => from === null || m.at >= from);

  return (
    <Screen
      scrollId="metric"
      header={
        <PageHeader
          title={metric.name}
          subtitle={t("body.metric.count", { count: inPeriod.length })}
          back={back()}
          actions={
            <>
              <IconButton label={t("body.log")} onClick={() => setSheet("log")}>
                <Plus size={22} />
              </IconButton>
              <IconButton
                label={t("body.metric.edit")}
                onClick={() => setSheet("edit")}
              >
                <Pencil size={19} />
              </IconButton>
            </>
          }
        >
          {measurements.length > 0 && (
            <Segmented
              label={t("history.periods.label")}
              size="sm"
              value={period.value}
              onChange={setPeriod}
              options={periodOptions(period.since)}
            />
          )}
        </PageHeader>
      }
    >
      {measurements.length === 0 ? (
        <Empty>{t("body.metric.empty")}</Empty>
      ) : inPeriod.length === 0 ? (
        <Empty>{t("body.metric.noneInPeriod")}</Empty>
      ) : (
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-10">
          <div className="flex flex-col gap-8">
            <section className="px-4 lg:px-0">
              <MetricChart metric={metric} series={series} units={units} />
            </section>
            <Stats metric={metric} series={series} units={units} />
          </div>
          <section className="pt-8 lg:pt-0">
            <SectionHeading>{t("body.metric.measurements")}</SectionHeading>
            <ul className={listClass}>
              {inPeriod.slice(0, shown).map((m) => (
                <li key={m.id}>
                  <MeasurementRow
                    metric={metric}
                    measurement={m}
                    units={units}
                    onEdit={() => setEditing(m.id)}
                  />
                </li>
              ))}
            </ul>
            {inPeriod.length > shown && (
              <div className="px-4 pt-2 lg:px-0">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShown(shown + 2 * PAGE)}
                >
                  {t("body.metric.showOlder")}
                </Button>
              </div>
            )}
          </section>
        </div>
      )}
      <LogSheet
        open={sheet === "log"}
        onOpenChange={(open) => !open && setSheet(null)}
        include={[metric.id]}
      />
      <EditMetricSheet
        metric={metric}
        open={sheet === "edit"}
        onOpenChange={(open) => !open && setSheet(null)}
      />
      <MeasurementSheet
        metric={metric}
        measurement={measurements.find((m) => m.id === editing) ?? null}
        onClose={() => setEditing(null)}
      />
    </Screen>
  );
}

type SideSeries = ReturnType<typeof sideSeries>;

function MetricChart(props: {
  metric: MetricDetail["metric"];
  series: SideSeries;
  units: DisplayUnits;
}) {
  const { t } = useTranslation();
  const { metric, units } = props;
  const unit = metricDisplayUnit(metric.unit, units);
  const options = smoothingOptions();
  // Of this device, like the period: how much to smooth is a way of looking.
  const [smoothing, setSmoothing] = usePreference(
    `metric-smoothing:${metric.id}`,
    options.map((o) => o.value),
    String(defaultSmoothing(metric)),
  );
  const { height, resize } = useChartHeight("metric", {
    narrow: 260,
    wide: 340,
  });
  const series: TimeSeries[] = props.series.map((s, i) => {
    const smoothed = smoothedFrom(
      s.all.map((m) => ({ at: m.at, value: m.value })),
      parseSmoothing(smoothing),
      s.points[0]?.at ?? null,
    );
    return {
      id: s.side ?? "none",
      label: sideName(metric.name, s.side),
      points: s.points.map((m) => ({
        t: m.at,
        v: m.value,
        ...(m.note && { detail: m.note }),
      })),
      kind: "line",
      color: seriesColor(i),
      trend: true,
      ...(smoothed && { smoothed }),
    };
  });
  return (
    <>
      <div className="flex pb-2">
        <Select
          label={t("body.smoothing.label")}
          size="sm"
          value={smoothing}
          onChange={setSmoothing}
          options={options}
        />
      </div>
      <TimeChart
        label={metric.name}
        height={height}
        resize={resize}
        series={series}
        formatValue={(v) => formatValueWithUnit(v, metric, units)}
        formatTime={formatDayTime}
        formatTrend={(perDay) => {
          const value = formatChange(perDay * DAYS_PER_MONTH, metric, units);
          return unit
            ? t("body.metric.trend", { value, unit })
            : t("body.metric.trendNoUnit", { value });
        }}
      />
    </>
  );
}

/** Latest, lowest, highest, and change in the period, a row per side. */
function Stats(props: {
  metric: MetricDetail["metric"];
  series: SideSeries;
  units: DisplayUnits;
}) {
  const { t } = useTranslation();
  const { metric, units } = props;
  const value = (v: number) => formatValue(v, metric, units);
  const sided = props.series.some((s) => s.side !== null);
  const unit = metricDisplayUnit(metric.unit, units);
  return (
    <section>
      <SectionHeading>
        {unit ? t("body.metric.statsIn", { unit }) : t("body.metric.stats")}
      </SectionHeading>
      <div className="mx-2 overflow-x-auto rounded-2xl bg-raised px-4 py-2 lg:mx-0">
        <table className="tabular w-full text-right text-[0.9375rem]">
          <thead>
            <tr className="text-sm text-ink-muted">
              {sided && (
                <th className="py-1 text-left font-medium">
                  {t("body.sides.label")}
                </th>
              )}
              <th className="py-1 font-medium">{t("body.metric.latest")}</th>
              <th className="py-1 font-medium">{t("body.metric.lowest")}</th>
              <th className="py-1 font-medium">{t("body.metric.highest")}</th>
              <th className="py-1 font-medium">{t("body.metric.change")}</th>
            </tr>
          </thead>
          <tbody>
            {props.series.map(({ side, points }) => {
              const values = points.map((p) => p.value);
              const change = changeOver(
                points.map((p) => ({ at: p.at, value: p.value })),
                Number.NEGATIVE_INFINITY,
              );
              const last = points.at(-1);
              return (
                <tr key={side ?? "none"} className="font-semibold">
                  {sided && (
                    <th scope="row" className="py-1 text-left font-medium">
                      {side ? sideShort(side) : "–"}
                    </th>
                  )}
                  <td className="py-1">{last ? value(last.value) : "–"}</td>
                  <td className="py-1">{value(Math.min(...values))}</td>
                  <td className="py-1">{value(Math.max(...values))}</td>
                  <td className="py-1">
                    {change ? formatChange(change.delta, metric, units) : "–"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const SOURCE_ICONS: Record<MeasurementSource, LucideIcon> = {
  manual: PenLine,
  health_connect: HeartPulse,
  import: FileDown,
};

function MeasurementRow(props: {
  metric: MetricDetail["metric"];
  measurement: MeasurementItem;
  units: DisplayUnits;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const { metric, measurement: m, units } = props;
  const Icon = SOURCE_ICONS[m.source] ?? PenLine;
  const source = t(`body.sources.${m.source}`);
  return (
    <button
      type="button"
      onClick={props.onEdit}
      className={`${rowClass} flex min-h-12 w-full items-center gap-3 py-2 text-left`}
    >
      <span role="img" aria-label={source} title={source} className="flex">
        <Icon size={16} className="text-ink-muted" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="tabular block text-sm text-ink-muted">
          {formatDayTimeOrDay(m.at)}
        </span>
        {m.note && <span className="block truncate text-sm">{m.note}</span>}
      </span>
      <span className="tabular shrink-0 font-semibold">
        {withSide(
          formatValueWithUnit(m.value, metric, units),
          metric.sided ? m.side : null,
        )}
      </span>
    </button>
  );
}

/** Imports without a time are stored at noon; show the day alone for them. */
function formatDayTimeOrDay(at: number): string {
  const time = Temporal.Instant.fromEpochMilliseconds(at)
    .toZonedDateTimeISO(Temporal.Now.timeZoneId())
    .toPlainTime();
  return time.hour === 12 && time.minute === 0 && time.second === 0
    ? formatDay(at)
    : formatDayTime(at);
}
