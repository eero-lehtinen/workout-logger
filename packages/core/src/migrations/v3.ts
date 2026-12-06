import type { Migration } from "./types.ts";

/**
 * Measurements: a metric can be sided, with the side on each measurement, and
 * charts are saved as rows of `chart_view`.
 */
export const v3: Migration = {
  version: 3,
  async up(db) {
    await db.schema
      .alterTable("metric")
      .addColumn("sided", "integer", (c) => c.notNull().defaultTo(0))
      .execute();
    await db.schema
      .alterTable("measurement")
      .addColumn("side", "text")
      .execute();
    await db.schema
      .createTable("chart_view")
      .addColumn("id", "text", (c) => c.primaryKey().notNull())
      .addColumn("hlc", "text", (c) => c.notNull())
      .addColumn("deleted", "integer", (c) => c.notNull().defaultTo(0))
      .addColumn("name", "text", (c) => c.notNull())
      .addColumn("position", "text", (c) => c.notNull())
      .addColumn("mode", "text", (c) => c.notNull())
      .addColumn("series_json", "text", (c) => c.notNull())
      .execute();
  },
  upgrade: {
    metric: ({ id, data }) => [
      { table: "metric", id, data: { ...data, sided: 0 } },
    ],
    measurement: ({ id, data }) => [
      { table: "measurement", id, data: { ...data, side: null } },
    ],
  },
};
