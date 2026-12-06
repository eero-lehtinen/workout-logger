import {
  IMPORT_ROW_LIMIT,
  ImportParseError,
  type ParsedTable,
  type ParseFailure,
  parseTable,
} from "@workout-logger/core/import";
import { FileUp } from "lucide-react";
import { Suspense, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../../components/button.tsx";
import { PageHeader, Screen } from "../../../components/page.tsx";
import { useDbQuery } from "../../../db/react.tsx";
import { i18n } from "../../../i18n/index.ts";
import { useGoBack } from "../../../lib/navigation.ts";
import { isNative } from "../../../lib/platform.ts";
import { inputClass } from "../fields.tsx";
import { ImportPreview } from "./import-preview.tsx";
import { MappingForm } from "./mapping-form.tsx";
import {
  importMetric,
  initialChoices,
  resolveImport,
} from "./mapping-state.ts";

const back = () => ({
  to: "/history/body" as const,
  label: i18n.t("body.metric.back"),
});

interface Source {
  /** The file's name; null for pasted text. */
  name: string | null;
  table: ParsedTable;
}

/** Measurements from a CSV or TSV file: choose it, map its columns, import. */
export function ImportPage() {
  const { t } = useTranslation();
  const goBack = useGoBack();
  const [source, setSource] = useState<Source | null>(null);
  return (
    <Screen
      scrollId="body-import"
      width="narrow"
      header={<PageHeader title={t("body.import.title")} back={back()} />}
    >
      {source ? (
        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-3 px-4 lg:px-0">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">
                {source.name ?? t("body.import.fromText")}
              </p>
              <p className="text-sm text-ink-muted">
                {t("body.import.rows", { count: source.table.rows.length })}
              </p>
            </div>
            <Button onClick={() => setSource(null)}>
              {t("body.import.another")}
            </Button>
          </div>
          <Mapped
            table={source.table}
            onDone={() => void goBack({ to: "/history/body" })}
          />
        </div>
      ) : (
        <SourcePicker onRead={setSource} />
      )}
    </Screen>
  );
}

function Mapped(props: { table: ParsedTable; onDone: () => void }) {
  const { table } = props;
  const items = useDbQuery("metrics", {});
  const existing = useMemo(() => items.map(importMetric), [items]);
  const [choices, setChoices] = useState(() => initialChoices(table, existing));
  const resolved = useMemo(
    () => resolveImport(table, existing, choices),
    [table, existing, choices],
  );
  const storedOf = useMemo(() => existing.map((m) => m.id).sort(), [existing]);
  return (
    <>
      <MappingForm
        table={table}
        choices={choices}
        resolved={resolved}
        onChange={setChoices}
      />
      <Suspense>
        <ImportPreview
          table={table}
          resolved={resolved}
          storedOf={storedOf}
          onDone={props.onDone}
        />
      </Suspense>
    </>
  );
}

/** Spreadsheets on Windows save CSV in the system code page, not UTF-8. */
async function readText(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function SourcePicker(props: { onRead: (source: Source) => void }) {
  const { t } = useTranslation();
  const fileInput = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<ParseFailure | "file" | null>(null);

  const read = (name: string | null, content: string) => {
    try {
      props.onRead({ name, table: parseTable(content) });
    } catch (e) {
      if (!(e instanceof ImportParseError)) throw e;
      setError(e.reason);
    }
  };

  return (
    <div className="flex flex-col gap-5 px-4 lg:px-0">
      <p className="text-[0.9375rem] text-ink-muted">
        {t("body.import.intro")}
      </p>
      <Button
        variant="primary"
        size="lg"
        onClick={() => fileInput.current?.click()}
      >
        <FileUp size={20} />
        {t("body.import.choose")}
      </Button>
      <input
        ref={fileInput}
        type="file"
        // Android's picker greys out files by MIME type, and the types it
        // gives CSV files vary by the app that made them.
        {...(!isNative && { accept: ".csv,.tsv,.txt,text/csv,text/plain" })}
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            read(file.name, await readText(file));
          } catch {
            setError("file");
          }
        }}
      />
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          read(null, text);
        }}
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-muted">
            {t("body.import.paste")}
          </span>
          <textarea
            value={text}
            rows={6}
            spellCheck={false}
            autoCapitalize="off"
            placeholder={t("body.import.pastePlaceholder")}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            className={`${inputClass} tabular h-auto resize-y py-2.5 font-normal whitespace-pre`}
          />
        </label>
        <Button type="submit" className="self-start" disabled={!text.trim()}>
          {t("body.import.read")}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-[0.9375rem] font-medium text-danger">
          {t(`body.import.errors.${error}`, { count: IMPORT_ROW_LIMIT })}
        </p>
      )}
    </div>
  );
}
