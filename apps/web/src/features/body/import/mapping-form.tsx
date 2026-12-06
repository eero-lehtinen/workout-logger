import type { MeasurementSide } from "@workout-logger/core";
import {
  type ColumnRole,
  dateInstant,
  type FileUnit,
  type ImportMetric,
  type ImportTable,
  parseDate,
  type ValueTarget,
} from "@workout-logger/core/import";
import { useTranslation } from "react-i18next";
import { SectionHeading } from "../../../components/headings.tsx";
import { Segmented } from "../../../components/segmented.tsx";
import { Select } from "../../../components/select.tsx";
import { deviceTimeZone } from "../../../lib/format.ts";
import { MetricFormFields } from "../metric-form.tsx";
import { formatDay, useDisplayUnits } from "../values.ts";
import {
  fileUnitsOf,
  type ImportChoices,
  newMetricFor,
  type ResolvedImport,
  withColumn,
} from "./mapping-state.ts";

const ROLES = [
  "skip",
  "date",
  "time",
  "note",
  "name",
  "value",
  "side",
] as const;
type Role = (typeof ROLES)[number];

const metricValue = (id: string) => `m:${id}`;

/** What each column holds, where the values go, and how dates are read. */
export function MappingForm(props: {
  table: ImportTable;
  choices: ImportChoices;
  resolved: ResolvedImport;
  onChange: (choices: ImportChoices) => void;
}) {
  const { t } = useTranslation();
  const units = useDisplayUnits();
  const { table, choices, resolved } = props;
  const { mapping, metrics } = resolved;
  const metricOptions = metrics.map((m) => ({
    value: metricValue(m.id),
    label: m.name || t("body.import.unnamedMetric"),
  }));
  const newOption = { value: "new", label: t("body.import.roles.newMetric") };

  /** The target a metric choice means, making the metric when it is new. */
  const pick = (
    value: string,
    label: string,
    old: ValueTarget,
  ): { target: ValueTarget; choices: ImportChoices } => {
    if (value === "new") {
      const made = newMetricFor(label);
      return {
        target: made.target,
        choices: {
          ...choices,
          newMetrics: [...choices.newMetrics, made.metric],
        },
      };
    }
    return {
      target: { metricId: value.slice(2), side: old.side, fileUnit: null },
      choices,
    };
  };

  const setName = (text: string, target: ValueTarget, base = choices) =>
    props.onChange({ ...base, names: { ...base.names, [text]: target } });

  return (
    <>
      <section>
        <SectionHeading>{t("body.import.columns")}</SectionHeading>
        <ul className="dividers flex flex-col">
          {table.headers.map((header, i) => {
            const role = mapping.columns[i] as ColumnRole;
            const name = header || t("body.import.unnamed", { index: i + 1 });
            const samples = table.rows
              .map((row) => row.cells[i] ?? "")
              .filter((cell) => cell !== "")
              .slice(0, 3);
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: a file's columns have no other identity, and never reorder
              <li key={i} className="flex flex-col gap-2 px-4 py-3 lg:px-0">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{name}</p>
                    <p className="tabular truncate text-sm text-ink-muted">
                      {samples.join(" · ")}
                    </p>
                  </div>
                  <Select
                    label={t("body.import.columnRole", { name })}
                    className="max-w-[55%]"
                    value={
                      role.kind === "metric"
                        ? role.metricId
                          ? metricValue(role.metricId)
                          : "skip"
                        : role.kind
                    }
                    onChange={(value) => {
                      if ((ROLES as readonly string[]).includes(value)) {
                        props.onChange(
                          withColumn(choices, i, { kind: value as Role }),
                        );
                        return;
                      }
                      const old =
                        role.kind === "metric"
                          ? role
                          : { metricId: null, side: null, fileUnit: null };
                      const picked = pick(value, header, old);
                      props.onChange(
                        withColumn(picked.choices, i, {
                          kind: "metric",
                          ...picked.target,
                        }),
                      );
                    }}
                    options={[
                      ...ROLES.map((value) => ({
                        value: value as string,
                        label: t(`body.import.roles.${value}`),
                      })),
                      ...metricOptions,
                      newOption,
                    ]}
                  />
                </div>
                {role.kind === "metric" && (
                  <TargetDetails
                    name={name}
                    target={role}
                    metrics={metrics}
                    onChange={(target) =>
                      props.onChange(
                        withColumn(choices, i, { kind: "metric", ...target }),
                      )
                    }
                  />
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {resolved.nameTexts.length > 0 && (
        <section>
          <SectionHeading>{t("body.import.names")}</SectionHeading>
          <ul className="dividers flex flex-col">
            {resolved.nameTexts.map((text) => {
              const target = mapping.names[text] as ValueTarget;
              return (
                <li
                  key={text}
                  className="flex flex-col gap-2 px-4 py-3 lg:px-0"
                >
                  <div className="flex items-center gap-3">
                    <p className="min-w-0 flex-1 truncate font-medium">
                      {text}
                    </p>
                    <Select
                      label={t("body.import.nameTarget", { name: text })}
                      className="max-w-[55%]"
                      value={
                        target.metricId ? metricValue(target.metricId) : "skip"
                      }
                      onChange={(value) => {
                        if (value === "skip") {
                          setName(text, { ...target, metricId: null });
                          return;
                        }
                        const picked = pick(value, text, target);
                        setName(text, picked.target, picked.choices);
                      }}
                      options={[
                        { value: "skip", label: t("body.import.roles.skip") },
                        ...metricOptions,
                        newOption,
                      ]}
                    />
                  </div>
                  <TargetDetails
                    name={text}
                    target={target}
                    metrics={metrics}
                    fallbackSide
                    onChange={(next) => setName(text, next)}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {resolved.usedNew.length > 0 && (
        <section>
          <SectionHeading>{t("body.import.newMetrics")}</SectionHeading>
          <div className="flex flex-col gap-3 px-4 lg:px-0">
            {resolved.usedNew.map((metric) => (
              <div key={metric.id} className="rounded-2xl bg-raised p-4">
                <MetricFormFields
                  draft={metric.draft}
                  units={units}
                  onChange={(draft) =>
                    props.onChange({
                      ...choices,
                      newMetrics: choices.newMetrics.map((m) =>
                        m.id === metric.id ? { ...m, draft } : m,
                      ),
                    })
                  }
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {resolved.dateFormats.includes("dmy") &&
        resolved.dateFormats.includes("mdy") && (
          <section>
            <SectionHeading>{t("body.import.dateOrder")}</SectionHeading>
            <div className="flex flex-col items-start gap-2 px-4 lg:px-0">
              <Segmented
                label={t("body.import.dateOrder")}
                value={mapping.dateFormat === "mdy" ? "mdy" : "dmy"}
                onChange={(dateFormat) =>
                  props.onChange({ ...choices, dateFormat })
                }
                options={[
                  { value: "dmy", label: t("body.import.dmy") },
                  { value: "mdy", label: t("body.import.mdy") },
                ]}
              />
              <DateReading
                sample={resolved.dateSample}
                format={mapping.dateFormat}
              />
            </div>
          </section>
        )}
    </>
  );
}

function DateReading(props: {
  sample: string | null;
  format: ResolvedImport["mapping"]["dateFormat"];
}) {
  const { t } = useTranslation();
  const date = props.sample && parseDate(props.sample, props.format);
  if (!props.sample || !date) return null;
  return (
    <p className="text-sm text-ink-muted">
      {t("body.import.dateOrderHint", {
        sample: props.sample,
        reading: formatDay(dateInstant(date, null, deviceTimeZone())),
      })}
    </p>
  );
}

type SideValue = MeasurementSide | "none";

/** The side and the file's unit, for a metric that has them. */
function TargetDetails(props: {
  name: string;
  target: ValueTarget;
  metrics: readonly ImportMetric[];
  /** Long shape: the side is for rows that don't state one. */
  fallbackSide?: boolean;
  onChange: (target: ValueTarget) => void;
}) {
  const { t } = useTranslation();
  const { target } = props;
  const metric = props.metrics.find((m) => m.id === target.metricId);
  const fileUnits = metric ? fileUnitsOf(metric) : [];
  if (!metric || (!metric.sided && fileUnits.length === 0)) return null;
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {metric.sided && (
        <Select<SideValue>
          label={t(
            props.fallbackSide
              ? "body.import.sideFallback"
              : "body.import.side",
            { name: props.name },
          )}
          size="sm"
          value={target.side ?? "none"}
          onChange={(side) =>
            props.onChange({ ...target, side: side === "none" ? null : side })
          }
          options={[
            { value: "left", label: t("body.sides.left") },
            { value: "right", label: t("body.sides.right") },
            { value: "none", label: t("body.sides.none") },
          ]}
        />
      )}
      {fileUnits.length > 0 && (
        <Select<FileUnit>
          label={t("body.import.unit", { name: props.name })}
          size="sm"
          value={target.fileUnit ?? (metric.unit as FileUnit)}
          onChange={(fileUnit) => props.onChange({ ...target, fileUnit })}
          options={fileUnits.map((unit) => ({ value: unit, label: unit }))}
        />
      )}
    </div>
  );
}
