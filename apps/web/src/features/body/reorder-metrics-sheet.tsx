import type { MetricItem } from "@workout-logger/core";
import { useTranslation } from "react-i18next";
import { Sheet } from "../../components/sheet.tsx";
import { GripHandle, SortableList } from "../../components/sortable.tsx";
import { useCommand, useDbQuery } from "../../db/react.tsx";

/**
 * The listed metrics, dragged into order. The order is among all metrics,
 * so a row's new index is the index of the listed metric it lands on.
 */
export function ReorderMetricsSheet(props: {
  metrics: readonly MetricItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const command = useCommand();
  const all = useDbQuery("metrics", {});
  return (
    <Sheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t("body.reorder")}
    >
      <SortableList
        items={props.metrics}
        className="dividers flex flex-col py-1"
        handleLabel={(metric) => t("body.reorderMove", { name: metric.name })}
        onMove={(metricId, toIndex) => {
          const target = props.metrics[toIndex];
          const index = all.findIndex((m) => m.id === target?.id);
          if (index !== -1) command("moveMetric", { metricId, toIndex: index });
        }}
        render={(metric, _index, handle) => (
          <div className="flex min-h-12 items-center gap-1 py-1 pr-2 pl-4">
            <span className="min-w-0 flex-1 truncate font-medium">
              {metric.name}
            </span>
            <GripHandle handle={handle} />
          </div>
        )}
      />
    </Sheet>
  );
}
