import * as v from "valibot";
import { describe, expect, it } from "vitest";
import { defaultSettings, lengthUnit, SETTINGS } from "./settings.ts";

describe("length_unit", () => {
  it("follows the weight unit until chosen", () => {
    const settings = defaultSettings();
    expect(lengthUnit(settings)).toBe("cm");
    expect(lengthUnit({ ...settings, weight_unit: "lb" })).toBe("in");
    expect(
      lengthUnit({ ...settings, weight_unit: "lb", length_unit: "cm" }),
    ).toBe("cm");
  });
});

describe("health_connect", () => {
  const schema = SETTINGS.health_connect.schema;

  it("keeps the known types once, in a fixed order", () => {
    expect(
      v.parse(schema, {
        types: ["body_fat", "weight", "weight"],
        sources_off: ["com.example.scale"],
      }),
    ).toEqual({
      types: ["weight", "body_fat"],
      sources_off: ["com.example.scale"],
    });
  });

  it("rejects a type this app doesn't import", () => {
    expect(
      v.safeParse(schema, { types: ["height"], sources_off: [] }).success,
    ).toBe(false);
  });
});

describe("rest_alert_volume", () => {
  const schema = SETTINGS.rest_alert_volume.schema;

  it("reads a percent", () => {
    expect(v.parse(schema, 80)).toBe(80);
  });

  it("reads the levels older apps wrote", () => {
    expect(v.parse(schema, "low")).toBe(30);
    expect(v.parse(schema, "medium")).toBe(55);
    expect(v.parse(schema, "high")).toBe(100);
  });

  it("rejects values outside the slider", () => {
    expect(v.safeParse(schema, 0).success).toBe(false);
    expect(v.safeParse(schema, 101).success).toBe(false);
    expect(v.safeParse(schema, 50.5).success).toBe(false);
  });
});
