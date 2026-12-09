import { afterEach, describe, expect, it, vi } from "vitest";
import { readNumberPreference } from "./preference.ts";

function mockStorage(values: Record<string, string>) {
  const store = new Map(Object.entries(values));
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("readNumberPreference", () => {
  it("reads and rounds an in-range value", () => {
    mockStorage({ h: "420", dec: "319.6" });
    expect(readNumberPreference("h", 180, 800, 300)).toBe(420);
    expect(readNumberPreference("dec", 180, 800, 300)).toBe(320);
  });

  it("falls back to initial when missing, invalid, or out of bounds", () => {
    mockStorage({ low: "50", high: "1200", bad: "tall", empty: "" });
    expect(readNumberPreference("missing", 180, 800, 300)).toBe(300);
    expect(readNumberPreference("low", 180, 800, 300)).toBe(300);
    expect(readNumberPreference("high", 180, 800, 300)).toBe(300);
    expect(readNumberPreference("bad", 180, 800, 300)).toBe(300);
    expect(readNumberPreference("empty", 180, 800, 300)).toBe(300);
  });
});
