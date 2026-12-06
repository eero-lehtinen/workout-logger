import type { DisplayUnits, MetricFields } from "@workout-logger/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FieldLabel } from "../../components/headings.tsx";
import { Select } from "../../components/select.tsx";
import { Switch } from "../../components/switch.tsx";
import { TextField } from "./fields.tsx";

const UNIT_KINDS = ["kg", "cm", "%", "none", "other"] as const;
type UnitKind = (typeof UNIT_KINDS)[number];

function unitKind(unit: string): UnitKind {
  if (unit === "") return "none";
  return unit === "kg" || unit === "cm" || unit === "%" ? unit : "other";
}

export interface MetricDraft {
  name: string;
  kind: UnitKind;
  /** The typed unit of kind `other`. */
  custom: string;
  sided: boolean;
}

export function draftOf(metric?: MetricFields): MetricDraft {
  const kind = metric ? unitKind(metric.unit) : "cm";
  return {
    name: metric?.name ?? "",
    kind,
    custom: kind === "other" ? (metric?.unit ?? "") : "",
    sided: metric?.sided ?? false,
  };
}

/** The draft's storage unit; null while kind `other` has no text. */
export function unitOf(draft: MetricDraft): string | null {
  if (draft.kind === "none") return "";
  if (draft.kind === "other") return draft.custom.trim() || null;
  return draft.kind;
}

/** The fields to save, or null while the draft has no name or unit. */
export function fieldsOf(draft: MetricDraft): MetricFields | null {
  const name = draft.name.trim();
  const unit = unitOf(draft);
  if (!name || unit === null) return null;
  return { name, unit, sided: draft.sided };
}

export function useMetricDraft(metric?: MetricFields) {
  return useState(() => draftOf(metric));
}

/** Name, unit, and whether the metric has two sides. */
export function MetricFormFields(props: {
  draft: MetricDraft;
  onChange: (draft: MetricDraft) => void;
  units: DisplayUnits;
  /**
   * Shows the unit without its choice: an existing metric keeps its unit
   * (`updateMetric`).
   */
  unitLocked?: boolean;
}) {
  const { t } = useTranslation();
  const { draft, units } = props;
  const set = (patch: Partial<MetricDraft>) =>
    props.onChange({ ...draft, ...patch });
  const labels: Record<UnitKind, string> = {
    kg: t("body.metricForm.unitWeight", { unit: units.weight }),
    cm: t("body.metricForm.unitLength", { unit: units.length }),
    "%": t("body.metricForm.unitPercent"),
    none: t("body.metricForm.unitNone"),
    other: t("body.metricForm.unitOther"),
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t("body.metricForm.name")}</FieldLabel>
        <TextField
          label={t("body.metricForm.name")}
          value={draft.name}
          onChange={(name) => set({ name })}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t("body.metricForm.unit")}</FieldLabel>
        {props.unitLocked ? (
          <p className="text-[0.9375rem]">
            <span className="font-semibold">
              {draft.kind === "other" ? draft.custom : labels[draft.kind]}
            </span>
            <span className="block text-sm text-ink-muted">
              {t("body.metricForm.unitLocked")}
            </span>
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Select
              label={t("body.metricForm.unit")}
              size="lg"
              value={draft.kind}
              onChange={(kind) => set({ kind })}
              options={UNIT_KINDS.map((value) => ({
                value,
                label: labels[value],
              }))}
            />
            {draft.kind === "other" && (
              <div className="min-w-24 flex-1">
                <TextField
                  label={t("body.metricForm.unitText")}
                  placeholder={t("body.metricForm.unitText")}
                  value={draft.custom}
                  maxLength={12}
                  onChange={(custom) => set({ custom })}
                />
              </div>
            )}
          </div>
        )}
      </div>
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{t("body.metricForm.sided")}</p>
          <p className="text-sm text-ink-muted">
            {t("body.metricForm.sidedHint")}
          </p>
        </div>
        <Switch
          label={t("body.metricForm.sided")}
          checked={draft.sided}
          onChange={(sided) => set({ sided })}
        />
      </div>
    </div>
  );
}
