import { afterEach, describe, expect, it } from "vitest";
import { setTranslator, t } from "./text";
import { cn } from "./utils";

describe("shared component texts", () => {
  afterEach(() => setTranslator((text) => text));

  it("are English until the app sets its translator", () => {
    expect(t("Copy")).toBe("Copy");
    setTranslator((text) => (text === "Copy" ? "Kopiera" : text));
    expect(t("Copy")).toBe("Kopiera");
  });
});

describe("cn", () => {
  it("joins the class names that are set", () => {
    expect(cn("a", false, null, undefined, "b")).toBe("a b");
  });
});
