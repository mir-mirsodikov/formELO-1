import { describe, expect, it } from "vitest";
import { parseConfig } from "./config";

describe("parseConfig", () => {
  it("accepts a valid config", () => {
    expect(parseConfig({ startYear: 2010 })).toEqual({ startYear: 2010 });
  });

  it("rejects a misspelled key", () => {
    expect(() => parseConfig({ startyear: 2010 })).toThrow();
  });

  it("rejects a string year", () => {
    expect(() => parseConfig({ startYear: "2010" })).toThrow();
  });
});
