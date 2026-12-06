import { Link } from "@tanstack/react-router";
import {
  type MeasurementEntry,
  type MeasurementSide,
  type MetricItem,
  metricDisplayUnit,
} from "@workout-logger/core";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, quietButtonClass } from "../../components/button.tsx";
import { FieldLabel } from "../../components/headings.tsx";
import { rowClass } from "../../components/list.ts";
import { Sheet } from "../../components/sheet.tsx";
import { useCommand, useDbQuery } from "../../db/react.tsx";
import { useMeasurementConsent } from "../../lib/measurement-consent.ts";
import { DateTimeField, isNumberOrEmpty, NumberField } from "./fields.tsx";
import { MeasurementConsent } from "./measurement-consent.tsx";
import { fieldsOf, MetricFormFields, useMetricDraft } from "./metric-form.tsx";
import { addableMetrics, isListed } from "./metrics.ts";
import {
  formatValue,
  fromLocalInput,
  parseValue,
  sideName,
  sideShort,
  toLocalInput,
  useDisplayUnits,
} from "./values.ts";

type Mode = "log" | "pick" | "new";

/**
 * One sheet for a measuring session: a time and a field per listed metric,
 * two for a sided one. Any subset can be filled in; it saves as one
 * transaction. "Add metric" swaps the sheet's content for the picker and
 * back, so the sheet stays one history entry.
 */
export function LogSheet(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Starts in the metric picker: the Body view's "Add metric". */
  pick?: boolean;
  /** Metrics to show a field for even without measurements. */
  include?: readonly string[];
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode | null>(null);
  const shown = mode ?? (props.pick ? "pick" : "log");
  const titles: Record<Mode, string> = {
    log: t("body.logSheet.title"),
    pick: t("body.pick.title"),
    new: t("body.metricForm.newTitle"),
  };
  return (
    <Sheet
      open={props.open}
      onOpenChange={(open) => {
        if (!open) setMode(null);
        props.onOpenChange(open);
      }}
      title={titles[shown]}
    >
      <LogContent
        mode={shown}
        setMode={setMode}
        include={props.include ?? []}
        onDone={() => {
          setMode(null);
          props.onOpenChange(false);
        }}
      />
    </Sheet>
  );
}

const fieldKey = (metricId: string, side: MeasurementSide | null) =>
  `${metricId}:${side ?? ""}`;

function LogContent(props: {
  mode: Mode;
  setMode: (mode: Mode) => void;
  include: readonly string[];
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const command = useCommand();
  const units = useDisplayUnits();
  const metrics = useDbQuery("metrics", {});
  const [added, setAdded] = useState<readonly string[]>([]);
  const [values, setValues] = useState<Readonly<Record<string, string>>>({});
  // Untouched, the time is the moment of saving, not of opening the sheet.
  const [time, setTime] = useState<string | null>(null);
  const consent = useMeasurementConsent();
  const [agreed, setAgreed] = useState(false);
  const now = toLocalInput(Date.now());

  const extra = new Set([...props.include, ...added]);
  // Before the first measurement the sheet offers body weight, and keeps
  // offering it when another metric is added next to it.
  const noneListed = !metrics.some(isListed);
  const fields = metrics.filter(
    (m) =>
      isListed(m) ||
      extra.has(m.id) ||
      (noneListed && m.builtinKey === "body_weight" && !m.archived),
  );
  const shownIds = new Set(fields.map((m) => m.id));

  if (props.mode === "pick") {
    return (
      <MetricPicker
        metrics={addableMetrics(metrics, shownIds)}
        onPick={async (metric) => {
          if (metric.archived) {
            await command("updateMetric", {
              metricId: metric.id,
              archived: false,
            });
          }
          setAdded([...added, metric.id]);
          props.setMode("log");
        }}
        onNew={() => props.setMode("new")}
      />
    );
  }
  if (props.mode === "new") {
    return (
      <NewMetric
        onCancel={() => props.setMode("pick")}
        onCreated={(id) => {
          setAdded([...added, id]);
          props.setMode("log");
        }}
      />
    );
  }

  const entries: MeasurementEntry[] = [];
  let invalid = false;
  for (const metric of fields) {
    for (const side of sidesOf(metric)) {
      const text = values[fieldKey(metric.id, side)] ?? "";
      if (!isNumberOrEmpty(text)) invalid = true;
      const value = parseValue(text, metric, units);
      if (value !== null) entries.push({ metricId: metric.id, side, value });
    }
  }
  const at = time === null ? Date.now() : fromLocalInput(time);
  const blocked =
    invalid ||
    entries.length === 0 ||
    at === null ||
    (consent.needed && !agreed);

  return (
    <form
      className="flex flex-col gap-4 px-4 pt-3 pb-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (blocked || at === null) return;
        if (consent.needed) consent.give();
        const ids = await command(
          "logMeasurements",
          { at, values: entries },
          { undoLabel: t("body.logSheet.saved", { count: entries.length }) },
        );
        if (ids) props.onDone();
      }}
    >
      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t("body.logSheet.time")}</FieldLabel>
        <DateTimeField
          label={t("body.logSheet.time")}
          value={time ?? now}
          max={now}
          onChange={setTime}
        />
      </div>
      {fields.map((metric, i) => {
        const unit = metricDisplayUnit(metric.unit, units);
        return (
          <div key={metric.id} className="flex flex-col gap-1.5">
            <FieldLabel>
              {unit
                ? t("body.logSheet.field", { name: metric.name, unit })
                : metric.name}
            </FieldLabel>
            <div className="flex gap-2">
              {sidesOf(metric).map((side, j) => {
                const key = fieldKey(metric.id, side);
                const last = metric.sides.find((s) => s.side === side)?.latest;
                return (
                  <NumberField
                    key={key}
                    label={sideName(metric.name, side)}
                    prefix={side && sideShort(side)}
                    value={values[key] ?? ""}
                    placeholder={last && formatValue(last.value, metric, units)}
                    autoFocus={i === 0 && j === 0}
                    onChange={(text) => setValues({ ...values, [key]: text })}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
      <button
        type="button"
        className={`${quietButtonClass} self-start`}
        onClick={() => props.setMode("pick")}
      >
        <Plus size={17} />
        {t("body.logSheet.addMetric")}
      </button>
      {consent.needed && (
        <MeasurementConsent checked={agreed} onChange={setAgreed} />
      )}
      <Button type="submit" variant="primary" size="lg" disabled={blocked}>
        {t("body.logSheet.save")}
      </Button>
    </form>
  );
}

function sidesOf(metric: MetricItem): (MeasurementSide | null)[] {
  return metric.sided ? ["left", "right"] : [null];
}

function MetricPicker(props: {
  metrics: readonly MetricItem[];
  onPick: (metric: MetricItem) => void;
  onNew: () => void;
}) {
  const { t } = useTranslation();
  const units = useDisplayUnits();
  return (
    <div className="flex flex-col pb-3">
      {props.metrics.length === 0 ? (
        <p className="px-4 py-6 text-center text-[0.9375rem] text-ink-muted">
          {t("body.pick.none")}
        </p>
      ) : (
        <ul className="dividers flex flex-col py-1">
          {props.metrics.map((metric) => (
            <li key={metric.id} className="flex items-center">
              <button
                type="button"
                className={`${rowClass} flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left`}
                onClick={() => props.onPick(metric)}
              >
                <span className="min-w-0 flex-1 truncate font-medium">
                  {metric.name}
                </span>
                <span className="shrink-0 text-sm text-ink-muted">
                  {metric.archived
                    ? t("body.pick.archived")
                    : metricDisplayUnit(metric.unit, units)}
                </span>
              </button>
              {/* A metric without measurements has no row to open it from. */}
              {metric.builtinKey === null && (
                <Link
                  to="/history/body/$metricId"
                  params={{ metricId: metric.id }}
                  aria-label={t("body.metricForm.editNamed", {
                    name: metric.name,
                  })}
                  className="mr-2 flex size-11 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-rule/40"
                >
                  <Pencil size={18} />
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="px-4 pt-2">
        <Button className="w-full" onClick={props.onNew}>
          <Plus size={17} />
          {t("body.pick.create")}
        </Button>
      </div>
    </div>
  );
}

function NewMetric(props: {
  onCancel: () => void;
  onCreated: (id: string) => void;
}) {
  const { t } = useTranslation();
  const command = useCommand();
  const units = useDisplayUnits();
  const [draft, setDraft] = useMetricDraft();
  const fields = fieldsOf(draft);
  return (
    <form
      className="flex flex-col gap-5 px-4 pt-3 pb-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!fields) return;
        const id = await command("createMetric", fields);
        if (id) props.onCreated(id);
      }}
    >
      <MetricFormFields draft={draft} onChange={setDraft} units={units} />
      <div className="flex gap-2">
        <Button className="flex-1" onClick={props.onCancel}>
          {t("common.cancel")}
        </Button>
        <Button
          type="submit"
          variant="primary"
          className="flex-1"
          disabled={!fields}
        >
          {t("body.metricForm.create")}
        </Button>
      </div>
    </form>
  );
}
