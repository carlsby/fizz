import assert from "node:assert/strict";
import { test } from "vitest";
import { createI18n, fill, storedLanguage } from ".";
import { missingFrom, placeholderMismatches, textsIn } from "./testing";

const languages = [
  { id: "en", name: "English", locale: "en-US", dictionary: null },
  { id: "sv", name: "Svenska", locale: "sv-SE", dictionary: { "{n} notes": "{n} anteckningar" } },
] as const;

test("t translates and fills in placeholders", () => {
  const setting = storedLanguage("test.language", ["en", "sv"]);
  const { t, locale, currentLang } = createI18n(languages, setting);
  setting.set("sv");
  assert.equal(t("{n} notes", { n: 3 }), "3 anteckningar");
  assert.equal(t("Missing"), "Missing");
  assert.equal(locale(), "sv-SE");
  setting.set("en");
  assert.equal(t("{n} notes", { n: 1 }), "1 notes");
  assert.equal(currentLang(), "en");
});

test("system falls back to the first language without a system language", () => {
  const setting = storedLanguage("test.language", ["en", "sv"]);
  setting.set("system");
  const { currentLang } = createI18n(languages, setting);
  if (typeof navigator === "undefined") assert.equal(currentLang(), "en");
  else assert.ok(["en", "sv"].includes(currentLang()));
});

test("the setting tells its listeners about changes", () => {
  const setting = storedLanguage("test.language", ["en", "sv"]);
  let calls = 0;
  const stop = setting.subscribe(() => calls++);
  setting.set("sv");
  stop();
  setting.set("en");
  assert.equal(calls, 1);
});

test("fill leaves unknown placeholders alone", () => {
  assert.equal(fill("{a} and {b}", { a: 1 }), "1 and {b}");
});

test("the test helpers find texts, missing entries and wrong placeholders", () => {
  const sources = { "a.ts": 't("One") + t( "Two \\"quoted\\"")', "b.rs": 'Err("Three")' };
  assert.deepEqual([...textsIn(sources)], ["One", 'Two "quoted"']);
  assert.deepEqual([...textsIn(sources, /Err\("([^"]*)"/)], ["Three"]);
  assert.deepEqual(missingFrom(["One", "Two"], { One: "Ett" }), ["Two"]);
  assert.deepEqual(placeholderMismatches({ "{n} x": "{m} x", "{n} y": "{n} y" }), ["{n} x"]);
});
