import {
  type ImportTable,
  type InvalidRow,
  planImport,
} from "@workout-logger/core/import";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../../components/button.tsx";
import { SectionHeading } from "../../../components/headings.tsx";
import { useCommand, useDbQuery } from "../../../db/react.tsx";
import { deviceTimeZone } from "../../../lib/format.ts";
import { useMeasurementConsent } from "../../../lib/measurement-consent.ts";
import { MeasurementConsent } from "../measurement-consent.tsx";
import { fieldsOf } from "../metric-form.tsx";
import {
  formatDayTime,
  formatValueWithUnit,
  sideName,
  useDisplayUnits,
} from "../values.ts";
import type { ResolvedImport } from "./mapping-state.ts";

const INVALID_SHOWN = 8;
const FIRST_SHOWN = 4;
const COUNTS = ["new", "changed", "unchanged", "invalid"] as const;

/**
 * What the file would write under the current mapping, compared with what
 * is stored, and the button that writes it.
 */
export function ImportPreview(props: {
  table: ImportTable;
  resolved: ResolvedImport;
  /** The ids of the metrics that exist, sorted: the stored rows to compare. */
  storedOf: readonly string[];
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const command = useCommand();
  const units = useDisplayUnits();
  const consent = useMeasurementConsent();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const { table, resolved } = props;
  const stored = useDbQuery("storedMeasurements", {
    metricIds: props.storedOf,
  });
  const plan = useMemo(
    () =>
      planImport(
        table,
        resolved.mapping,
        resolved.metrics,
        stored,
        deviceTimeZone(),
      ),
    [table, resolved.mapping, resolved.metrics, stored],
  );

  if (resolved.problem) {
    return (
      <PreviewSection>
        <p className="text-[0.9375rem] text-ink-muted">
          {t(`body.import.problems.${resolved.problem}`)}
        </p>
      </PreviewSection>
    );
  }

  const rows = plan.rows.filter((row) => row.status !== "unchanged");
  const written = new Set(rows.map((row) => row.metricId));
  const blocked = busy || rows.length === 0 || (consent.needed && !agreed);

  async function run() {
    if (blocked) return;
    setBusy(true);
    if (consent.needed) consent.give();
    const count = await command(
      "importMeasurements",
      {
        newMetrics: resolved.usedNew.flatMap((metric) => {
          const fields = fieldsOf(metric.draft);
          return fields && written.has(metric.id)
            ? [{ id: metric.id, ...fields }]
            : [];
        }),
        rows: rows.map(({ id, metricId, side, at, value, note }) => ({
          id,
          metricId,
          side,
          at,
          value,
          note,
        })),
      },
      { undoLabel: t("body.import.done", { count: rows.length }) },
    );
    setBusy(false);
    if (count !== undefined) props.onDone();
  }

  return (
    <PreviewSection>
      <ul className="tabular flex flex-col gap-0.5 text-[0.9375rem]">
        {COUNTS.filter((key) => plan.counts[key] > 0).map((key) => (
          <li
            key={key}
            className={key === "new" || key === "changed" ? "font-medium" : ""}
          >
            {t(`body.import.counts.${key}`, { count: plan.counts[key] })}
          </li>
        ))}
      </ul>
      {rows.length > 0 && (
        <div className="text-sm text-ink-muted">
          <p className="font-medium text-ink">{t("body.import.first")}</p>
          <ul className="tabular">
            {rows.slice(0, FIRST_SHOWN).map((row) => {
              const metric = resolved.metrics.find(
                (m) => m.id === row.metricId,
              );
              return (
                <li key={row.id}>
                  {t("body.import.firstRow", {
                    time: formatDayTime(row.at),
                    name: sideName(metric?.name ?? "", row.side),
                    value: formatValueWithUnit(
                      row.value,
                      { unit: metric?.unit ?? "" },
                      units,
                    ),
                  })}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {plan.invalid.length > 0 && <InvalidRows rows={plan.invalid} />}
      {rows.length === 0 && plan.counts.unchanged > 0 && (
        <p className="text-[0.9375rem] text-ink-muted">
          {t("body.import.nothing")}
        </p>
      )}
      {rows.length > 0 && consent.needed && (
        <MeasurementConsent checked={agreed} onChange={setAgreed} />
      )}
      <Button variant="primary" size="lg" disabled={blocked} onClick={run}>
        {t("body.import.submit", { count: rows.length })}
      </Button>
    </PreviewSection>
  );
}

function PreviewSection(props: { children: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <section>
      <SectionHeading>{t("body.import.preview")}</SectionHeading>
      <div className="flex flex-col gap-4 px-4 lg:px-0">{props.children}</div>
    </section>
  );
}

function InvalidRows(props: { rows: readonly InvalidRow[] }) {
  const { t } = useTranslation();
  const more = props.rows.length - INVALID_SHOWN;
  return (
    <div className="text-sm text-ink-muted">
      <p className="font-medium text-ink">{t("body.import.invalid.title")}</p>
      <ul>
        {props.rows.slice(0, INVALID_SHOWN).map((row) => (
          <li key={`${row.line}:${row.reason}:${row.text}`}>
            {t("body.import.invalid.line", {
              line: row.line,
              reason: t(`body.import.invalid.${row.reason}`, {
                text: row.text,
              }),
            })}
          </li>
        ))}
        {more > 0 && <li>{t("body.import.invalid.more", { count: more })}</li>}
      </ul>
    </div>
  );
}
