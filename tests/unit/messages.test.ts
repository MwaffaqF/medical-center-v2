import { IntlMessageFormat } from "intl-messageformat";
import { describe, expect, it } from "vitest";
import { readdirSync } from "node:fs";
import ar from "@/messages/ar";
import en from "@/messages/en";
import { applyChange } from "@/scripts/messages.mjs";

function keys(tree: object, prefix = ""): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "object" && value !== null ? keys(value, `${prefix}${key}.`) : [`${prefix}${key}`],
  );
}

function placeholders(text: string): string[] {
  // An argument is `{name}` or `{name, …}`; plural branches like `{year of experience}` are text.
  return [...new Set([...text.matchAll(/\{\s*(\w+)\s*[,}]/g)].map((match) => match[1]))].sort();
}

describe("message files", () => {
  it("load every area file in both languages", () => {
    for (const [locale, tree] of [["ar", ar], ["en", en]] as const) {
      const files = readdirSync(new URL(`../../messages/${locale}/`, import.meta.url))
        .filter((name) => name.endsWith(".json"))
        .map((name) => name.replace(/\.json$/, ""))
        .sort();
      expect(Object.keys(tree).sort(), `messages/${locale}/index.ts`).toEqual(files);
    }
  });

  it("have the same keys in Arabic and English", () => {
    expect(keys(ar).sort()).toEqual(keys(en).sort());
  });

  it("are all valid message formats (a stray { or } breaks a text)", () => {
    for (const [locale, tree] of [["ar", ar], ["en", en]] as const) {
      for (const key of keys(tree)) {
        const text = key.split(".").reduce((node: never, part) => node[part], tree as never) as string;
        expect(() => new IntlMessageFormat(text, locale), `${locale} ${key}`).not.toThrow();
      }
    }
  });

  it("use the same placeholders in both languages, and no empty texts", () => {
    const get = (tree: object, key: string) => key.split(".").reduce((node: never, part) => node[part], tree as never) as string;
    for (const key of keys(ar)) {
      expect(get(ar, key).trim(), key).not.toBe("");
      expect(get(en, key).trim(), key).not.toBe("");
      expect(placeholders(get(ar, key)), key).toEqual(placeholders(get(en, key)));
    }
  });
});

describe("applyChange (scripts/messages.mjs)", () => {
  it("adds nested keys, changes and removes them", () => {
    const tree: Record<string, unknown> = {};
    applyChange(tree, "a.b.c", "x");
    expect(tree).toEqual({ a: { b: { c: "x" } } });
    applyChange(tree, "a.b.c", "y");
    applyChange(tree, "a.d", "z");
    expect(tree).toEqual({ a: { b: { c: "y" }, d: "z" } });
    applyChange(tree, "a.b.c", null);
    expect(tree).toEqual({ a: { b: {}, d: "z" } });
  });

  it("refuses to put a group under a text", () => {
    const tree = { a: "text" };
    expect(() => applyChange(tree, "a.b", "x")).toThrow();
  });
});
