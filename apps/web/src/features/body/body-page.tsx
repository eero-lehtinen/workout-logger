import { Link, useNavigate } from "@tanstack/react-router";
import {
  changeOver,
  type DisplayUnits,
  type MetricItem,
  startOfDay,
} from "@workout-logger/core";
import { ArrowUpDown, FileUp, HeartPulse, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, buttonClass, IconButton } from "../../components/button.tsx";
import { SectionHeading } from "../../components/headings.tsx";
import { listClass, rowClass } from "../../components/list.ts";
import { MoreMenu } from "../../components/more-menu.tsx";
import { PageHeader, Screen } from "../../components/page.tsx";
import { Segmented } from "../../components/segmented.tsx";
import { useDbQuery } from "../../db/react.tsx";
import { deviceTimeZone, todayIso } from "../../lib/format.ts";
import { useHealthSupported } from "../../lib/health-connect.ts";
import { periodOptions, periodStart, usePeriod } from "../history/period.ts";
import { HealthConnectSheet } from "../settings/health-connect.tsx";
import { CombinedChart } from "./chart/combined-chart.tsx";
import { LogSheet } from "./log-sheet.tsx";
import { isListed } from "./metrics.ts";
import { ReorderMetricsSheet } from "./reorder-metrics-sheet.tsx";
import { Sparkline } from "./sparkline.tsx";
import {
  formatChange,
  formatDay,
  formatValue,
  formatValueWithUnit,
  useDisplayUnits,
  withSide,
} from "./values.ts";
import { HistoryViewSwitch } from "./view-switch.tsx";

/** The start of the history period as an instant; null for all time. */
export function usePeriodFrom() {
  const [period, setPeriod] = usePeriod();
  const start = periodStart(period, todayIso());
  return {
    period,
    setPeriod,
    from: start ? startOfDay(start, deviceTimeZone()) : null,
  };
}

type Sheet = "log" | "pick" | "reorder" | null;

export function BodyPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const metrics = useDbQuery("metrics", { pointsFrom: null });
  const views = useDbQuery("chartViews");
  const units = useDisplayUnits();
  const { period, setPeriod, from } = usePeriodFrom();
  const [sheet, setSheet] = useState<Sheet>(null);
  const listed = metrics.filter(isListed);

  return (
    <Screen
      scrollId="body"
      header={
        <PageHeader
          title={t("history.title")}
          actions={
            <>
              <IconButton label={t("body.log")} onClick={() => setSheet("log")}>
                <Plus size={22} />
              </IconButton>
              <MoreMenu
                label={t("body.more")}
                items={[
                  ...(listed.length > 1
                    ? [
                        {
                          label: t("body.reorder"),
                          icon: <ArrowUpDown size={18} />,
                          onClick: () => setSheet("reorder"),
                        },
                      ]
                    : []),
                  {
                    label: t("body.import.menu"),
                    icon: <FileUp size={18} />,
                    onClick: () =>
                      void navigate({ to: "/history/body/import" }),
                  },
                ]}
              />
            </>
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <HistoryViewSwitch view="body" />
            {listed.length > 0 && (
              <Segmented
                label={t("history.periods.label")}
                size="sm"
                value={period.value}
                onChange={setPeriod}
                options={periodOptions(period.since)}
              />
            )}
          </div>
        </PageHeader>
      }
    >
      {(listed.length > 0 || views.length > 0) && (
        <CombinedChart metrics={metrics} from={from} />
      )}
      {listed.length === 0 ? (
        <EmptyBody onLog={() => setSheet("log")} />
      ) : (
        <section>
          <SectionHeading>{t("body.list.title")}</SectionHeading>
          <ul className={listClass}>
            {listed.map((metric) => (
              <li key={metric.id}>
                <MetricRow metric={metric} units={units} from={from} />
              </li>
            ))}
          </ul>
          <div className="px-4 pt-3 lg:px-0">
            <Button onClick={() => setSheet("pick")}>
              <Plus size={17} />
              {t("body.list.add")}
            </Button>
          </div>
        </section>
      )}
      <LogSheet
        open={sheet === "log" || sheet === "pick"}
        pick={sheet === "pick"}
        onOpenChange={(open) => !open && setSheet(null)}
      />
      <ReorderMetricsSheet
        metrics={listed}
        open={sheet === "reorder"}
        onOpenChange={(open) => !open && setSheet(null)}
      />
    </Screen>
  );
}

/** The ways measurements get in. */
function EmptyBody(props: { onLog: () => void }) {
  const { t } = useTranslation();
  const health = useHealthSupported();
  const [connecting, setConnecting] = useState(false);
  return (
    <div className="flex flex-col items-center gap-4 px-6 py-10 text-center">
      <div className="flex max-w-sm flex-col gap-1.5">
        <h2 className="text-lg font-semibold">{t("body.empty.title")}</h2>
        <p className="text-[0.9375rem] text-ink-muted">
          {t("body.empty.text")}
        </p>
      </div>
      <div className="flex flex-col items-center gap-2">
        <Button variant="primary" onClick={props.onLog}>
          <Plus size={17} />
          {t("body.empty.log")}
        </Button>
        <Link to="/history/body/import" className={buttonClass("ghost")}>
          <FileUp size={17} />
          {t("body.empty.import")}
        </Link>
        {health && (
          <Button variant="ghost" onClick={() => setConnecting(true)}>
            <HeartPulse size={17} />
            {t("body.empty.healthConnect")}
          </Button>
        )}
      </div>
      {health && (
        <HealthConnectSheet open={connecting} onOpenChange={setConnecting} />
      )}
    </div>
  );
}

function MetricRow(props: {
  metric: MetricItem;
  units: DisplayUnits;
  from: number | null;
}) {
  const { t } = useTranslation();
  const { metric, units } = props;
  const from = props.from ?? Number.NEGATIVE_INFINITY;
  const sides = metric.sides.map((side) => ({
    ...side,
    points: side.points.filter((p) => p.at >= from),
  }));
  const latestAt = Math.max(...sides.map((s) => s.latest.at));
  const changes = sides.flatMap((side) => {
    const change = changeOver(side.points, from);
    return change
      ? [withSide(formatChange(change.delta, metric, units), side.side)]
      : [];
  });
  const last = sides.at(-1);
  return (
    <Link
      to="/history/body/$metricId"
      params={{ metricId: metric.id }}
      className={`${rowClass} flex items-center gap-3 py-2.5`}
    >
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{metric.name}</p>
        <p className="tabular flex flex-wrap gap-x-3 text-[0.9375rem]">
          {sides.map((side) => (
            <span key={side.side ?? "none"}>
              {side === last
                ? withSide(
                    formatValueWithUnit(side.latest.value, metric, units),
                    side.side,
                  )
                : withSide(
                    formatValue(side.latest.value, metric, units),
                    side.side,
                  )}
            </span>
          ))}
        </p>
        <p className="tabular truncate text-sm text-ink-muted">
          {changes.length > 0
            ? t("body.list.latestChange", {
                date: formatDay(latestAt),
                change: changes.join(", "),
              })
            : formatDay(latestAt)}
        </p>
      </div>
      <Sparkline
        series={sides.map((s) => s.points)}
        from={from}
        to={Date.now()}
        label={t("body.list.sparkline", { name: metric.name })}
      />
    </Link>
  );
}
