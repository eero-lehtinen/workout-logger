import Papa from "papaparse";

/** A file's cells as text. Line numbers are 1-based and count the header. */
export interface ParsedTable {
  headers: string[];
  rows: { line: number; cells: string[] }[];
  delimiter: string;
}

export const IMPORT_ROW_LIMIT = 20_000;

export type ParseFailure = "empty" | "noRows" | "tooManyRows" | "unreadable";

export class ImportParseError extends Error {
  readonly reason: ParseFailure;

  constructor(reason: ParseFailure) {
    super(`import: ${reason}`);
    this.name = "ImportParseError";
    this.reason = reason;
  }
}

/**
 * Reads CSV or TSV text: a header row, then data rows. The delimiter (comma,
 * semicolon, tab, or pipe) is detected. Blank lines are skipped; a row
 * shorter than the header is padded, so a trailing empty column may be left
 * out of a line.
 */
export function parseTable(text: string): ParsedTable {
  const body = text.replace(/^﻿/, "");
  if (body.trim() === "") throw new ImportParseError("empty");
  // The guess counts fields per line, and a blank line has one: it is made
  // without them. The real pass keeps them, so rows know their line.
  const { delimiter } = Papa.parse<string[]>(body, {
    header: false,
    skipEmptyLines: "greedy",
    preview: 50,
    delimitersToGuess: [",", ";", "\t", "|"],
  }).meta;
  const result = Papa.parse<string[]>(body, {
    header: false,
    skipEmptyLines: false,
    delimiter,
  });
  // A quote that never closes swallows the rest of the file into one cell.
  if (result.errors.some((e) => e.type === "Quotes")) {
    throw new ImportParseError("unreadable");
  }
  const lines = result.data
    .map((cells, index) => ({
      line: index + 1,
      cells: cells.map((c) => c.trim()),
    }))
    .filter((row) => row.cells.some((c) => c !== ""));
  const [header, ...rows] = lines;
  if (!header) throw new ImportParseError("empty");
  if (rows.length === 0) throw new ImportParseError("noRows");
  if (rows.length > IMPORT_ROW_LIMIT) throw new ImportParseError("tooManyRows");
  const width = header.cells.length;
  return {
    headers: header.cells,
    rows: rows.map((row) => ({
      line: row.line,
      cells: Array.from({ length: width }, (_, i) => row.cells[i] ?? ""),
    })),
    delimiter: result.meta.delimiter,
  };
}
