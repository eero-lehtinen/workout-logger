import {
  HEALTH_TYPES,
  type HealthConnectSetting,
  type HealthType,
} from "@workout-logger/core";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/button.tsx";
import { Sheet } from "../../components/sheet.tsx";
import { Switch } from "../../components/switch.tsx";
import { toasts } from "../../components/toasts.tsx";
import { useCommand, useDb, useDbQuery } from "../../db/react.tsx";
import { formatDateTime } from "../../lib/format.ts";
import {
  type HealthState,
  importHealth,
  refreshHealth,
  requestHealthAccess,
  useHealthState,
  useHealthSupported,
} from "../../lib/health-connect.ts";
import { useMeasurementConsent } from "../../lib/measurement-consent.ts";
import { MeasurementConsent } from "../body/measurement-consent.tsx";
import { Row, Section } from "./settings-rows.tsx";

/** Settings → Measurements, in the Android app only. */
export function MeasurementsSection() {
  const { t } = useTranslation();
  const supported = useHealthSupported();
  const { health_connect: setting } = useDbQuery("settings");
  const [open, setOpen] = useState(false);
  if (!supported) return null;
  return (
    <Section title={t("settings.health.section")}>
      <Row
        label={t("settings.health.title")}
        hint={
          setting.types.length > 0
            ? t("settings.health.rowOn", {
                types: setting.types
                  .map((type) => t(`settings.health.types.${type}`))
                  .join(", "),
              })
            : t("settings.health.rowOff")
        }
      >
        <Button onClick={() => setOpen(true)}>
          {t("settings.health.open")}
        </Button>
      </Row>
      <HealthConnectSheet open={open} onOpenChange={setOpen} />
    </Section>
  );
}

export function HealthConnectSheet(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t("settings.health.title")}
    >
      <HealthConnect />
    </Sheet>
  );
}

function HealthConnect() {
  const { t } = useTranslation();
  const db = useDb();
  const command = useCommand();
  const state = useHealthState();
  const { health_connect: setting } = useDbQuery("settings");
  const consent = useMeasurementConsent();
  const [agreed, setAgreed] = useState(false);

  useEffect(() => void refreshHealth(), []);

  const save = (value: HealthConnectSetting) =>
    command("setSetting", { key: "health_connect", value });

  async function setType(type: HealthType, on: boolean) {
    const types = HEALTH_TYPES.filter((other) =>
      other === type ? on : setting.types.includes(other),
    );
    if (on) {
      const access = await requestHealthAccess(types);
      if (!access.types.includes(type)) {
        toasts.add({
          title: t("settings.health.refused"),
          description: t("settings.health.refusedHint"),
        });
        return;
      }
      if (consent.needed) consent.give();
    }
    await save({ ...setting, types });
    if (on) void importHealth(db, { full: true });
  }

  async function setSource(source: string, on: boolean) {
    const off = setting.sources_off.filter((other) => other !== source);
    await save({ ...setting, sources_off: on ? off : [...off, source] });
    // A full read: the rows of the source are found by its records.
    void importHealth(db, { full: true });
  }

  if (state.availability === "unknown") return <div className="h-40" />;
  if (state.availability !== "available") {
    return (
      <p className="px-4 pt-2 pb-6 text-[0.9375rem] text-ink-muted">
        {t(`settings.health.${state.availability}`)}
      </p>
    );
  }

  const active = setting.types.filter((type) =>
    state.access.types.includes(type),
  );
  const sources = Object.entries(state.sources).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  const blocked = consent.needed && !agreed;

  return (
    <div className="flex flex-col gap-5 px-4 pt-2 pb-5">
      <p className="text-[0.9375rem] text-ink-muted">
        {t("settings.health.intro")}
      </p>
      {consent.needed && (
        <MeasurementConsent checked={agreed} onChange={setAgreed} />
      )}
      <ul className="flex flex-col gap-3">
        {HEALTH_TYPES.map((type) => {
          const on = setting.types.includes(type);
          const allowed = state.access.types.includes(type);
          return (
            <li key={type} className="flex items-center gap-4">
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {t(`settings.health.types.${type}`)}
                </p>
                {on && !allowed && (
                  <p className="text-sm text-danger">
                    {t("settings.health.notAllowed")}
                  </p>
                )}
              </div>
              {on && !allowed && (
                <Button size="sm" onClick={() => void setType(type, true)}>
                  {t("settings.health.allow")}
                </Button>
              )}
              <Switch
                label={t(`settings.health.types.${type}`)}
                checked={on}
                disabled={blocked && !on}
                onChange={(next) => void setType(type, next)}
              />
            </li>
          );
        })}
      </ul>

      {active.length > 0 && state.historyFeature && !state.access.history && (
        <div className="flex items-center gap-4">
          <p className="min-w-0 flex-1 text-sm text-ink-muted">
            {t("settings.health.noHistory")}
          </p>
          <Button
            size="sm"
            onClick={async () => {
              const access = await requestHealthAccess(active);
              if (access.history) void importHealth(db, { full: true });
              else {
                toasts.add({
                  title: t("settings.health.refused"),
                  description: t("settings.health.refusedHint"),
                });
              }
            }}
          >
            {t("settings.health.allowHistory")}
          </Button>
        </div>
      )}

      {sources.length > 0 && (
        <div className="flex flex-col gap-3">
          <div>
            <p className="font-medium">{t("settings.health.sources")}</p>
            <p className="text-sm text-ink-muted">
              {t("settings.health.sourcesHint")}
            </p>
          </div>
          <ul className="flex flex-col gap-3">
            {sources.map(([source, count]) => (
              <li key={source} className="flex items-center gap-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.9375rem]">{source}</p>
                  <p className="text-sm text-ink-muted">
                    {t("settings.health.records", { count })}
                  </p>
                </div>
                <Switch
                  label={source}
                  checked={!setting.sources_off.includes(source)}
                  onChange={(on) => void setSource(source, on)}
                />
              </li>
            ))}
          </ul>
        </div>
      )}

      {active.length > 0 && (
        <div className="flex items-center gap-4">
          <p className="min-w-0 flex-1 text-sm text-ink-muted" role="status">
            <LastImport state={state} />
          </p>
          <Button
            disabled={state.running}
            onClick={() => void importHealth(db, { full: true })}
          >
            {t("settings.health.importNow")}
          </Button>
        </div>
      )}
    </div>
  );
}

function LastImport(props: { state: HealthState }) {
  const { t } = useTranslation();
  const { running, failed, last } = props.state;
  if (running) return t("settings.health.running");
  if (failed) return t("settings.health.failed");
  if (!last) return t("settings.health.never");
  return t("settings.health.last", {
    time: formatDateTime(last.at),
    written: last.written,
    removed: last.removed,
  });
}
