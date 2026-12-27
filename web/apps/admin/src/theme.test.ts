import { describe, expect, it } from "vitest";
import { initials } from "./Shell";
import { isActive } from "./router";
import { DEFAULT_THEME, parseTheme } from "./theme";

describe("parseTheme", () => {
  it("reads a saved theme", () => {
    expect(parseTheme('{"mode":"dark","colour":"plum"}')).toEqual({ mode: "dark", colour: "plum" });
  });
  it("falls back to the default when nothing usable is saved", () => {
    for (const raw of [null, "", "not json", "null", "42", "[]"]) expect(parseTheme(raw)).toEqual(DEFAULT_THEME);
  });
  it("keeps the valid half of a partly unknown theme", () => {
    expect(parseTheme('{"mode":"dark","colour":"neon"}')).toEqual({ mode: "dark", colour: "teal" });
    expect(parseTheme('{"mode":"<x>","colour":"blue"}')).toEqual({ mode: "auto", colour: "blue" });
  });
});

describe("navigation", () => {
  it("marks a section active on its detail pages, but Overview only on /", () => {
    expect(isActive("/assistants", "/assistants")).toBe(true);
    expect(isActive("/assistants", "/assistants/asst_1")).toBe(true);
    expect(isActive("/assistants", "/assistants-old")).toBe(false);
    expect(isActive("/", "/")).toBe(true);
    expect(isActive("/", "/billing")).toBe(false);
  });
  it("makes initials from the name, or the email when there is none", () => {
    expect(initials("Demo Admin", "admin@demo.test")).toBe("DA");
    expect(initials("  ", "platform@local.test")).toBe("P");
    expect(initials("प्रिया", "p@x.test")).toBe("प");
  });
});
