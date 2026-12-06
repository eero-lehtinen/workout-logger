import type { MetricDetail } from "@workout-logger/core";
import { useTranslation } from "react-i18next";
import { Button, dangerAlignClass } from "../../components/button.tsx";
import { Sheet } from "../../components/sheet.tsx";
import { useCommand } from "../../db/react.tsx";
import { useGoBack } from "../../lib/navigation.ts";
import { fieldsOf, MetricFormFields, useMetricDraft } from "./metric-form.tsx";
import { useDisplayUnits } from "./values.ts";

/** Rename a metric, change its sides, archive it, or delete it. */
export function EditMetricSheet(props: {
  metric: MetricDetail["metric"];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t("body.metricForm.editTitle")}
    >
      <EditMetric
        metric={props.metric}
        onClose={() => props.onOpenChange(false)}
      />
    </Sheet>
  );
}

function EditMetric(props: {
  metric: MetricDetail["metric"];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const command = useCommand();
  const units = useDisplayUnits();
  const goBack = useGoBack();
  const { metric } = props;
  const [draft, setDraft] = useMetricDraft(metric);
  const fields = fieldsOf(draft);
  const leave = async (
    name: "updateMetric" | "deleteMetric",
    undoLabel: string,
  ) => {
    props.onClose();
    if (name === "deleteMetric") {
      await command(name, { metricId: metric.id }, { undoLabel });
    } else {
      await command(
        name,
        { metricId: metric.id, archived: true },
        { undoLabel },
      );
    }
    await goBack({ to: "/history/body" });
  };
  return (
    <form
      className="flex flex-col gap-5 px-4 pt-3 pb-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!fields) return;
        await command("updateMetric", {
          metricId: metric.id,
          name: fields.name,
          sided: fields.sided,
        });
        props.onClose();
      }}
    >
      <MetricFormFields
        draft={draft}
        onChange={setDraft}
        units={units}
        unitLocked
      />
      <Button type="submit" variant="primary" size="lg" disabled={!fields}>
        {t("common.save")}
      </Button>
      <div className="flex flex-col items-start gap-1">
        <Button
          variant="ghost"
          className={dangerAlignClass}
          onClick={() =>
            leave(
              "updateMetric",
              t("body.metricForm.archived", { name: metric.name }),
            )
          }
        >
          {t("body.metricForm.archive")}
        </Button>
        <p className="text-sm text-ink-muted">
          {t("body.metricForm.archiveHint")}
        </p>
        <Button
          variant="danger"
          className={dangerAlignClass}
          onClick={() =>
            leave(
              "deleteMetric",
              t("body.metricForm.deleted", { name: metric.name }),
            )
          }
        >
          {t("body.metricForm.delete")}
        </Button>
      </div>
    </form>
  );
}
