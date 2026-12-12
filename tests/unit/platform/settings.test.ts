import { beforeEach, describe, expect, it } from "vitest";
import { unscopedDb } from "@/server/db/client";
import { DEFAULT_PLATFORM_SETTINGS, getPlatformSettings, updatePlatformSettings } from "@/server/platform/settings";
import { normalizePhone, whatsappUrl } from "@/lib/phone";
import { truncateAll } from "@/tests/setup/db";

beforeEach(truncateAll);

async function admin() {
  return unscopedDb.user.create({ data: { email: "admin@example.test", name: "A", passwordHash: "x", platformRole: "admin" } });
}

describe("platform settings", () => {
  it("uses the temporary name and no WhatsApp number until saved", async () => {
    expect(await getPlatformSettings()).toEqual({ ...DEFAULT_PLATFORM_SETTINGS });
  });

  it("saves a normalised WhatsApp number and audits the change", async () => {
    const actor = await admin();
    const saved = await updatePlatformSettings(actor.id, { nameAr: " منصة ", nameEn: "Platform", whatsappNumber: "٠٩٤٤ ١٢٣ ٤٥٦" }, "203.0.113.9");
    expect(saved).toEqual({ nameAr: "منصة", nameEn: "Platform", whatsappNumber: "+963944123456" });
    const row = await unscopedDb.platformSetting.findUniqueOrThrow({ where: { id: "platform" } });
    expect(row.whatsappNumber).toBe("+963944123456");
    const log = await unscopedDb.auditLog.findFirstOrThrow({ where: { action: "platform.settings_updated" } });
    expect(log).toMatchObject({ actorId: actor.id, before: { whatsappNumber: null }, after: { whatsappNumber: "+963944123456" } });
  });

  it("clears the number when left empty, and refuses bad input", async () => {
    const actor = await admin();
    await updatePlatformSettings(actor.id, { nameAr: "م", nameEn: "P", whatsappNumber: "+963944123456" }, null);
    expect((await updatePlatformSettings(actor.id, { nameAr: "م", nameEn: "P", whatsappNumber: " " }, null)).whatsappNumber).toBeNull();
    await expect(updatePlatformSettings(actor.id, { nameAr: "م", nameEn: "P", whatsappNumber: "12" }, null)).rejects.toMatchObject({ code: "phone_invalid" });
    await expect(updatePlatformSettings(actor.id, { nameAr: "", nameEn: "P", whatsappNumber: "" }, null)).rejects.toMatchObject({ code: "name_required" });
    await expect(updatePlatformSettings(actor.id, { nameAr: "م", nameEn: "x".repeat(81), whatsappNumber: "" }, null)).rejects.toMatchObject({ code: "name_required" });
  });
});

describe("phone helpers", () => {
  it("normalises Syrian and international numbers", () => {
    expect(normalizePhone("0944123456")).toBe("+963944123456");
    expect(normalizePhone("00963 944 123 456")).toBe("+963944123456");
    expect(normalizePhone("+44 20 7946 0958")).toBe("+442079460958");
    expect(normalizePhone("hello")).toBeNull();
  });

  it("builds a wa.me link with an encoded message", () => {
    expect(whatsappUrl("+963944123456")).toBe("https://wa.me/963944123456");
    expect(whatsappUrl("+963944123456", "مرحباً & أهلاً")).toBe(`https://wa.me/963944123456?text=${encodeURIComponent("مرحباً & أهلاً")}`);
  });
});
