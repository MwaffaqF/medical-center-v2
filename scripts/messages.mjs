#!/usr/bin/env node
/**
 * Adds or changes texts in messages/ar/*.json and messages/en/*.json without shell quoting.
 * The first part of a key names the area file: `booking.title` goes to messages/<locale>/booking.json.
 *
 *   node scripts/messages.mjs <changes.json>
 *
 * <changes.json> maps dotted keys to { "ar": "...", "en": "..." }, e.g.
 *   { "common.save": { "ar": "حفظ", "en": "Save" } }
 * A value of null removes the key from both languages. A new area also needs its import in
 * messages/<locale>/index.ts (the script says so). Keys are written in insertion order; the
 * files keep 2-space indentation and a trailing newline.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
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
  const created = new Set();
  for (const locale of LOCALES) {
    const byArea = new Map();
    for (const [key, value] of Object.entries(changes)) {
      if (value !== null && typeof value[locale] !== "string") throw new Error(`${key}: missing "${locale}" text`);
      const [area, ...rest] = key.split(".");
      if (rest.length === 0) throw new Error(`${key}: a key needs an area first, e.g. "booking.${key}"`);
      if (!byArea.has(area)) byArea.set(area, []);
      byArea.get(area).push([rest.join("."), value === null ? null : value[locale]]);
    }
    for (const [area, entries] of byArea) {
      const path = new URL(`../messages/${locale}/${area}.json`, import.meta.url);
      if (!existsSync(path)) created.add(area);
      const tree = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
      for (const [key, text] of entries) applyChange(tree, key, text);
      writeFileSync(path, `${JSON.stringify(tree, null, 2)}\n`);
    }
  }
  for (const area of created) console.log(`new area "${area}": add its import to messages/ar/index.ts and messages/en/index.ts`);
  console.log(`updated ${Object.keys(changes).length} key(s) in ${LOCALES.join(", ")}`);
}
