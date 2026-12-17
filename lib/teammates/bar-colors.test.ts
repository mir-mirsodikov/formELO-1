import { describe, expect, it } from "vitest";
import { MIN_DISTANCE, sideColors } from "./bar-colors";

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const dist = (x: string, y: string) => {
  const [p, q] = [hex(x), hex(y)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

describe("sideColors", () => {
  it("shifts B when both sides share a colour, far enough to tell apart", () => {
    const { a, b } = sideColors("#27f4d2", "#27f4d2");
    expect(a).toBe("#27f4d2");
    expect(b).toMatch(/^#[0-9a-f]{6}$/);
    expect(dist(a, b)).toBeGreaterThan(MIN_DISTANCE);
  });

  it("darkens a light colour and lightens a dark one", () => {
    expect(sideColors("#27f4d2", "#27f4d2").b).toBe("#158674");
    expect(sideColors("#0b2f63", "#0b2f63").b).toBe("#798da9");
  });

  it("leaves clearly different colours unchanged", () => {
    expect(sideColors("#ff8000", "#0b2f63")).toEqual({ a: "#ff8000", b: "#0b2f63" });
  });

  it("shifts B when the hex values are near-identical", () => {
    const { a, b } = sideColors("#8cb4ed", "#7ca3da");
    expect(a).toBe("#8cb4ed");
    expect(b).not.toBe("#7ca3da");
    expect(dist(a, b)).toBeGreaterThan(MIN_DISTANCE);
  });

  it("accepts short hex and is case-insensitive", () => {
    expect(sideColors("#FFF", "#ffffff").b).not.toBe("#ffffff");
  });

  it("does not throw on malformed colours; equal strings shift B, others kept", () => {
    expect(() => sideColors("", "not-a-colour")).not.toThrow();
    expect(sideColors("red", "blue")).toEqual({ a: "red", b: "blue" });
    expect(sideColors("var(--x)", "var(--x)").b).toBe("color-mix(in srgb, var(--x) 55%, var(--foreground))");
    expect(sideColors("#12", "#12345g")).toEqual({ a: "#12", b: "#12345g" });
  });
});
