import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Segmented } from "../../components/segmented.tsx";
import { readPreference, usePreference } from "../../lib/preference.ts";

const VIEWS = ["training", "body"] as const;
export type HistoryView = (typeof VIEWS)[number];

const KEY = "history-view";
const PATHS = { training: "/history", body: "/history/body" } as const;

/** Where the History tab opens: the view this device showed last. */
export function historyTabPath(): (typeof PATHS)[HistoryView] {
  return PATHS[readPreference(KEY, VIEWS, "training")];
}

/**
 * Training or Body, at the top of both views. Switching replaces the history
 * entry, so back leaves History from either view as it does from one.
 */
export function HistoryViewSwitch(props: { view: HistoryView }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [remembered, remember] = usePreference(KEY, VIEWS, "training");
  // Also a view opened by its URL is the one the tab comes back to.
  useEffect(() => {
    if (remembered !== props.view) remember(props.view);
  });
  return (
    <Segmented
      label={t("body.view.label")}
      size="sm"
      value={props.view}
      onChange={(view) => void navigate({ to: PATHS[view], replace: true })}
      options={VIEWS.map((view) => ({
        value: view,
        label: t(`body.view.${view}`),
      }))}
    />
  );
}
