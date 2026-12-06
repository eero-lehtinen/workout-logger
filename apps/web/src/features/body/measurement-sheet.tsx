import {
  type MeasurementItem,
  type MeasurementSide,
  type MetricDetail,
  metricDisplayUnit,
} from "@workout-logger/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, dangerAlignClass } from "../../components/button.tsx";
import { FieldLabel } from "../../components/headings.tsx";
import { Segmented } from "../../components/segmented.tsx";
import { Sheet } from "../../components/sheet.tsx";
import { useCommand } from "../../db/react.tsx";
import { useMeasurementConsent } from "../../lib/measurement-consent.ts";
import { DateTimeField, NumberField, TextField } from "./fields.tsx";
import { MeasurementConsent } from "./measurement-consent.tsx";
import {
  formatValue,
  fromLocalInput,
  parseValue,
  toLocalInput,
  useDisplayUnits,
} from "./values.ts";

type SideChoice = MeasurementSide | "none";

/** Value, time, side, and note of one measurement, and its delete. */
export function MeasurementSheet(props: {
  metric: MetricDetail["metric"];
  /** The measurement to edit; the sheet is closed without one. */
  measurement: MeasurementItem | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet
      open={props.measurement !== null}
      onOpenChange={(open) => !open && props.onClose()}
      title={t("body.measurement.title")}
    >
      {props.measurement && (
        <EditMeasurement
          key={props.measurement.id}
          metric={props.metric}
          measurement={props.measurement}
          onClose={props.onClose}
        />
      )}
    </Sheet>
  );
}

function EditMeasurement(props: {
  metric: MetricDetail["metric"];
  measurement: MeasurementItem;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const command = useCommand();
  const units = useDisplayUnits();
  const { metric, measurement } = props;
  const [value, setValue] = useState(() =>
    formatValue(measurement.value, metric, units),
  );
  const [time, setTime] = useState(() => toLocalInput(measurement.at));
  const [side, setSide] = useState<SideChoice>(measurement.side ?? "none");
  const [note, setNote] = useState(measurement.note);
  const unit = metricDisplayUnit(metric.unit, units);
  const valueLabel = unit
    ? t("body.measurement.value", { unit })
    : t("body.measurement.valueNoUnit");

  // Untouched fields keep their stored precision: the text is rounded.
  const stored = parseValue(value, metric, units);
  const at = fromLocalInput(time);
  const changedValue = value !== formatValue(measurement.value, metric, units);
  const changedTime = time !== toLocalInput(measurement.at);
  // An edit uploads the value again, so it needs the consent a new one does.
  const consent = useMeasurementConsent();
  const [agreed, setAgreed] = useState(false);
  const blocked = stored === null || at === null || (consent.needed && !agreed);

  return (
    <form
      className="flex flex-col gap-4 px-4 pt-3 pb-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (blocked || stored === null || at === null) return;
        if (consent.needed) consent.give();
        await command("updateMeasurement", {
          measurementId: measurement.id,
          ...(changedValue && { value: stored }),
          ...(changedTime && { at }),
          note,
          ...(metric.sided && { side: side === "none" ? null : side }),
        });
        props.onClose();
      }}
    >
      <div className="flex flex-col gap-1.5">
        <FieldLabel>{valueLabel}</FieldLabel>
        <NumberField label={valueLabel} value={value} onChange={setValue} />
      </div>
      {metric.sided && (
        <div className="flex flex-col items-start gap-1.5">
          <FieldLabel>{t("body.sides.label")}</FieldLabel>
          <Segmented
            label={t("body.sides.label")}
            value={side}
            onChange={setSide}
            options={[
              { value: "left", label: t("body.sides.left") },
              { value: "right", label: t("body.sides.right") },
              { value: "none", label: t("body.sides.none") },
            ]}
          />
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t("body.logSheet.time")}</FieldLabel>
        <DateTimeField
          label={t("body.logSheet.time")}
          value={time}
          onChange={setTime}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t("body.measurement.note")}</FieldLabel>
        <TextField
          label={t("body.measurement.note")}
          placeholder={t("body.measurement.notePlaceholder")}
          value={note}
          maxLength={200}
          onChange={setNote}
        />
      </div>
      {consent.needed && (
        <MeasurementConsent checked={agreed} onChange={setAgreed} />
      )}
      <Button type="submit" variant="primary" size="lg" disabled={blocked}>
        {t("common.save")}
      </Button>
      <Button
        variant="danger"
        className={`${dangerAlignClass} self-start`}
        onClick={async () => {
          await command(
            "deleteMeasurement",
            { measurementId: measurement.id },
            { undoLabel: t("body.measurement.deleted") },
          );
          props.onClose();
        }}
      >
        {t("body.measurement.delete")}
      </Button>
    </form>
  );
}
