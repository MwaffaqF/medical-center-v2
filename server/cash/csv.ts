import { moneyInputValue } from "@/lib/money";

/**
 * CSV files for spreadsheets (Excel, Google Sheets, Numbers). UTF-8 with a byte-order mark so
 * Excel reads Arabic correctly; CRLF line ends; every field quoted when needed. A field that starts
 * with = + - @ (or a tab or carriage return) gets a leading apostrophe, so a patient's name can
 * never run as a spreadsheet formula.
 */

export function csvField(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
  return `﻿${[header, ...rows].map((row) => row.map(csvField).join(",")).join("\r\n")}\r\n`;
}

/** An amount as a plain number a spreadsheet can add up: "1500", "12.5". */
export function csvAmount(minor: number, decimals: number): string {
  return moneyInputValue(minor, decimals);
}

/** A file name such as cash-2027-03-10.csv (Latin letters only, safe in a header). */
export function csvFileName(prefix: string, ...parts: string[]): string {
  return `${[prefix, ...parts].join("-").replace(/[^A-Za-z0-9_.-]/g, "")}.csv`;
}
