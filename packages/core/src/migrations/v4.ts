import type { Migration } from "./types.ts";

/**
 * Adds the `scaled` mode to `chart_view.mode`. Existing rows stay valid, so no
 * table or row changes; the version bump keeps older clients from reading a
 * mode they don't know.
 */
export const v4: Migration = {
  version: 4,
  async up() {},
};
