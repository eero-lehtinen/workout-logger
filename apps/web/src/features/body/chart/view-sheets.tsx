import type { ChartViewItem } from "@workout-logger/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../../components/button.tsx";
import { FieldLabel } from "../../../components/headings.tsx";
import { Sheet } from "../../../components/sheet.tsx";
import { GripHandle, SortableList } from "../../../components/sortable.tsx";
import { useCommand } from "../../../db/react.tsx";
import { TextField } from "../fields.tsx";

/** Names a new view, or renames `view`. */
export function ViewNameSheet(props: {
  /** The view to rename; without one the sheet makes a view. */
  view?: ChartViewItem | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (viewId: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.view ? t("body.chart.renameTitle") : t("body.chart.newView")}
    >
      <NameForm
        view={props.view}
        onCreated={props.onCreated}
        onClose={() => props.onOpenChange(false)}
      />
    </Sheet>
  );
}

function NameForm(props: {
  view: ChartViewItem | undefined;
  onCreated: (viewId: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const command = useCommand();
  const [name, setName] = useState(props.view?.name ?? "");
  const trimmed = name.trim();
  return (
    <form
      className="flex flex-col gap-4 px-4 pt-3 pb-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!trimmed) return;
        if (props.view) {
          await command("updateChartView", {
            viewId: props.view.id,
            name: trimmed,
          });
        } else {
          const id = await command("createChartView", { name: trimmed });
          if (id) props.onCreated(id);
        }
        props.onClose();
      }}
    >
      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t("body.chart.name")}</FieldLabel>
        <TextField
          label={t("body.chart.name")}
          placeholder={t("body.chart.namePlaceholder")}
          value={name}
          maxLength={40}
          onChange={setName}
        />
      </div>
      <Button type="submit" variant="primary" size="lg" disabled={!trimmed}>
        {props.view ? t("common.save") : t("body.chart.create")}
      </Button>
    </form>
  );
}

export function ReorderViewsSheet(props: {
  views: readonly ChartViewItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const command = useCommand();
  return (
    <Sheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t("body.chart.reorder")}
    >
      <SortableList
        items={props.views}
        className="dividers flex flex-col py-1"
        handleLabel={(view) => t("body.chart.reorderMove", { name: view.name })}
        onMove={(viewId, toIndex) =>
          command("moveChartView", { viewId, toIndex })
        }
        render={(view, _index, handle) => (
          <div className="flex min-h-12 items-center gap-1 py-1 pr-2 pl-4">
            <span className="min-w-0 flex-1 truncate font-medium">
              {view.name}
            </span>
            <GripHandle handle={handle} />
          </div>
        )}
      />
    </Sheet>
  );
}
