import { describe, expect, it } from "vitest";
import { MAX_MINOR, formatMoney, moneyInputValue, parseMoney, rescaleMinor } from "@/lib/money";

const SYP = { code: "SYP", decimals: 0, symbolAr: "ل.س", symbolEn: "SYP" };
const USD = { code: "USD", decimals: 2, symbolAr: "$", symbolEn: "$" };

describe("parseMoney", () => {
  it("reads Latin and Arabic digits with thousands separators", () => {
    expect(parseMoney("300", 0)).toBe(300);
    expect(parseMoney("١٥٠٠", 0)).toBe(1500);
    expect(parseMoney("1,500,000", 0)).toBe(1_500_000);
    expect(parseMoney("١٬٥٠٠", 0)).toBe(1500);
    expect(parseMoney("1 500", 0)).toBe(1500);
    expect(parseMoney("۲۵۰", 0)).toBe(250);
  });

  it("reads decimals up to the currency's places", () => {
    expect(parseMoney("12.5", 2)).toBe(1250);
    expect(parseMoney("12٫50", 2)).toBe(1250);
    expect(parseMoney("12.", 2)).toBe(1200);
    expect(parseMoney("300.00", 0)).toBe(300);
    expect(parseMoney("12.505", 2)).toBe("invalid");
    expect(parseMoney("12.5", 0)).toBe("invalid");
  });

  it("empty is no amount; anything odd is invalid", () => {
    expect(parseMoney("  ", 0)).toBeNull();
    for (const bad of ["-5", "abc", "1e3", "12.3.4", ".5", "0x10", String(MAX_MINOR + 1)]) expect(parseMoney(bad, 0), bad).toBe("invalid");
    expect(parseMoney(String(MAX_MINOR), 0)).toBe(MAX_MINOR);
  });
});

describe("showing money", () => {
  it("formats in both languages", () => {
    expect(formatMoney(1500, SYP, "ar")).toBe("1,500 ل.س");
    expect(formatMoney(1500, SYP, "en")).toBe("1,500 SYP");
    expect(formatMoney(1250, USD, "en")).toBe("$12.50");
    expect(formatMoney(1200, USD, "en")).toBe("$12");
    expect(formatMoney(1250, USD, "ar")).toBe("12.50 $");
  });

  it("gives form values and keeps typed numbers when the currency changes", () => {
    expect(moneyInputValue(1250, 2)).toBe("12.50");
    expect(moneyInputValue(1200, 2)).toBe("12");
    expect(moneyInputValue(300, 0)).toBe("300");
    expect(moneyInputValue(null, 2)).toBe("");
    expect(rescaleMinor(300, 0, 2)).toBe(30000);
    expect(rescaleMinor(1250, 2, 0)).toBe(13);
  });
});
