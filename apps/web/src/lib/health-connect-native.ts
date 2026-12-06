import { type PluginListenerHandle, registerPlugin } from "@capacitor/core";
import type { HealthRecord, HealthType } from "@workout-logger/core";

/** The types the app may read, and whether it may read past 30 days. */
export interface HealthAccess {
  types: HealthType[];
  history: boolean;
}

export type HealthAvailability = "available" | "updateRequired" | "unavailable";

/**
 * HealthConnectPlugin.kt in apps/android. It only reads. A call rejects
 * with the code `UNAVAILABLE`, `NO_PERMISSION`, or `FAILED`.
 */
export interface HealthSource {
  /** `history`: the device's Health Connect can grant history access. */
  availability(): Promise<{ status: HealthAvailability; history: boolean }>;
  access(): Promise<HealthAccess>;
  /** Shows Health Connect's permission screens; resolves to what is held after. */
  requestAccess(options: {
    types: HealthType[];
    history: boolean;
  }): Promise<HealthAccess>;
  /** A page of a type's records, oldest first; `pageToken` continues. */
  readRecords(options: {
    type: HealthType;
    pageToken?: string;
  }): Promise<{ records: HealthRecord[]; pageToken?: string }>;
  /** A token for a type's changes from now on. It lasts 30 days. */
  changesToken(options: { type: HealthType }): Promise<{ token: string }>;
  /** A page of changes; `expired` means the type must be read in full. */
  changes(options: { token: string }): Promise<{
    expired: boolean;
    records?: HealthRecord[];
    deleted?: string[];
    token?: string;
    hasMore?: boolean;
  }>;
}

interface HealthConnectPlugin extends HealthSource {
  /** Health Connect's "privacy policy" link opened the app. */
  addListener(
    event: "rationale",
    listener: () => void,
  ): Promise<PluginListenerHandle>;
}

export const healthConnectPlugin =
  registerPlugin<HealthConnectPlugin>("HealthConnect");
