import type { MetricItem } from "@workout-logger/core";
import { describe, expect, it } from "vitest";
import { addableMetrics, isListed } from "./metrics.ts";

const metric = (id: string, over: Partial<MetricItem> = {}): MetricItem => ({
  id,
  name: id,
  unit: "cm",
  sided: false,
  builtinKey: id,
  archived: false,
  count: 0,
  sides: [],
  ...over,
});

describe("isListed", () => {
  it("needs measurements and no archive flag", () => {
    expect(isListed(metric("a", { count: 2 }))).toBe(true);
    expect(isListed(metric("a"))).toBe(false);
    expect(isListed(metric("a", { count: 2, archived: true }))).toBe(false);
  });
});

describe("addableMetrics", () => {
  it("offers what isn't shown, archived metrics included", () => {
    const metrics = [
      metric("weight", { count: 3 }),
      metric("waist"),
      metric("neck", { count: 1, archived: true }),
    ];
    expect(
      addableMetrics(metrics, new Set(["weight"])).map((m) => m.id),
    ).toEqual(["waist", "neck"]);
  });

  it("hides an unused built-in whose name a custom metric has", () => {
    const metrics = [
      metric("upper_arm", { name: "Upper arm" }),
      metric("thigh", { name: "Thigh", count: 1 }),
      metric("own-arm", { name: " upper ARM", builtinKey: null, count: 4 }),
      metric("own-thigh", { name: "Thigh", builtinKey: null }),
    ];
    expect(addableMetrics(metrics, new Set()).map((m) => m.id)).toEqual([
      "thigh",
      "own-arm",
      "own-thigh",
    ]);
  });

  it("hides the unused upper arm when the user has a Biceps metric", () => {
    const metrics = [
      metric("upper_arm", { name: "Upper arm" }),
      metric("forearm", { name: "Forearm" }),
      metric("own", { name: "Biceps", builtinKey: null, count: 9 }),
    ];
    expect(addableMetrics(metrics, new Set()).map((m) => m.id)).toEqual([
      "forearm",
      "own",
    ]);
  });
});
