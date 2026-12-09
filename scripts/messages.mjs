#!/usr/bin/env node
/**
 * Adds or changes texts in messages/ar.json and messages/en.json without shell quoting.
 *
 *   node scripts/messages.mjs <changes.json>
 *
 * <changes.json> maps dotted keys to { "ar": "...", "en": "..." }, e.g.
 *   { "common.save": { "ar": "حفظ", "en": "Save" } }
 * A value of null removes the key from both files. Keys are written in insertion order; the
 * files keep 2-space indentation and a trailing newline.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const LOCALES = ["ar", "en"];

export function applyChange(tree, dottedKey, value) {
  const parts = dottedKey.split(".");
  let node = tree;
  for (const part of parts.slice(0, -1)) {
    if (node[part] === undefined) node[part] = {};
    if (typeof node[part] !== "object") throw new Error(`${dottedKey}: "${part}" is a text, not a group`);
    node = node[part];
  }
  const last = parts[parts.length - 1];
  if (value === null) delete node[last];
  else node[last] = value;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  if (!file) {
    console.error("usage: node scripts/messages.mjs <changes.json>");
    process.exit(1);
  }
  const changes = JSON.parse(readFileSync(file, "utf8"));
  for (const locale of LOCALES) {
    const path = new URL(`../messages/${locale}.json`, import.meta.url);
    const tree = JSON.parse(readFileSync(path, "utf8"));
    for (const [key, value] of Object.entries(changes)) {
      if (value !== null && typeof value[locale] !== "string") throw new Error(`${key}: missing "${locale}" text`);
      applyChange(tree, key, value === null ? null : value[locale]);
    }
    writeFileSync(path, `${JSON.stringify(tree, null, 2)}\n`);
  }
  console.log(`updated ${Object.keys(changes).length} key(s) in ${LOCALES.join(", ")}`);
}
