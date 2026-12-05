/**
 * Safari has no `Temporal` before 27.3. The polyfill is loaded only where
 * it is missing. The page and the DB worker each await this before their
 * first use; nothing calls `Temporal` while a module loads.
 */
export async function ensureTemporal(): Promise<void> {
  if (!("Temporal" in globalThis)) await import("temporal-polyfill/global");
}
