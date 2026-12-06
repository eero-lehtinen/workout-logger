import {
  type DisplayUnits,
  displayUnits,
  fromMetricUnit,
  type MeasurementSide,
  type MetricItem,
  metricDisplayUnit,
  toMetricUnit,
} from "@workout-logger/core";
import { useDbQuery } from "../../db/react.tsx";
import { i18n } from "../../i18n/index.ts";
import { dateFormat, numberFormat } from "../../lib/format.ts";

/** What the UI needs of a metric to show its values. */
export type MetricUnit = Pick<MetricItem, "unit">;

export function useDisplayUnits(): DisplayUnits {
  return displayUnits(useDbQuery("settings"));
}

const VALUE = { maximumFractionDigits: 2, useGrouping: false } as const;
const CHANGE = {
  maximumFractionDigits: 1,
  useGrouping: false,
  signDisplay: "exceptZero",
} as const;

/** A stored value in its display unit, without the unit: `35.5`. */
export function formatValue(
  value: number,
  metric: MetricUnit,
  units: DisplayUnits,
): string {
  return numberFormat(VALUE).format(fromMetricUnit(value, metric.unit, units));
}

function withUnit(text: string, metric: MetricUnit, units: DisplayUnits) {
  const unit = metricDisplayUnit(metric.unit, units);
  return unit ? i18n.t("body.value", { value: text, unit }) : text;
}

/** `35.5 cm`; a metric without a unit shows the bare number. */
export function formatValueWithUnit(
  value: number,
  metric: MetricUnit,
  units: DisplayUnits,
): string {
  return withUnit(formatValue(value, metric, units), metric, units);
}

/** A signed difference of two stored values: `+0.4`. */
export function formatChange(
  delta: number,
  metric: MetricUnit,
  units: DisplayUnits,
): string {
  return numberFormat(CHANGE).format(fromMetricUnit(delta, metric.unit, units));
}

export function formatChangeWithUnit(
  delta: number,
  metric: MetricUnit,
  units: DisplayUnits,
): string {
  return withUnit(formatChange(delta, metric, units), metric, units);
}

/**
 * A typed decimal with a comma or a point; null for anything else. Signed,
 * unlike a set's fields: a metric of the user's own can be below zero.
 */
export function parseDecimal(text: string): number | null {
  const normalized = text.trim().replace(",", ".").replace("−", "-");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

/** The storage value of entered text; null for empty or invalid text. */
export function parseValue(
  text: string,
  metric: MetricUnit,
  units: DisplayUnits,
): number | null {
  const value = parseDecimal(text);
  return value === null ? null : toMetricUnit(value, metric.unit, units);
}

export function sideShort(side: MeasurementSide): string {
  return i18n.t(
    side === "left" ? "body.sides.leftShort" : "body.sides.rightShort",
  );
}

/** "Upper arm L" for a side, the bare name without one. */
export function sideName(name: string, side: MeasurementSide | null): string {
  return side
    ? i18n.t("body.sides.named", { name, side: sideShort(side) })
    : name;
}

/** "L 35.5" for a side, the bare text without one. */
export function withSide(text: string, side: MeasurementSide | null): string {
  return side
    ? i18n.t("body.sides.short", { side: sideShort(side), value: text })
    : text;
}

/** A measurement's day, in the device's zone: `12 Jun 2026`. */
export function formatDay(at: number): string {
  return dateFormat({ day: "numeric", month: "short", year: "numeric" }).format(
    at,
  );
}

/** `12 Jun 2026, 7:30`. */
export function formatDayTime(at: number): string {
  return dateFormat({
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(at);
}

/** A `datetime-local` input's value for an instant, in the device's zone. */
export function toLocalInput(at: number): string {
  return Temporal.Instant.fromEpochMilliseconds(at)
    .toZonedDateTimeISO(Temporal.Now.timeZoneId())
    .toPlainDateTime()
    .toString({ smallestUnit: "minute" });
}

/** The instant of a `datetime-local` value; null if it isn't one. */
export function fromLocalInput(value: string): number | null {
  try {
    return Temporal.PlainDateTime.from(value).toZonedDateTime(
      Temporal.Now.timeZoneId(),
    ).epochMilliseconds;
  } catch {
    return null;
  }
}
