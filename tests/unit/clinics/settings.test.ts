import { beforeEach, describe, expect, it } from "vitest";
import { getClinicSettings, updateClinicSettings } from "@/server/clinics/settings";
import { unscopedDb } from "@/server/db/client";
import { DEMO_PROFILE, seed } from "@/prisma/seed";
import { makeClinics } from "@/tests/setup/factories";
import { truncateAll } from "@/tests/setup/db";

beforeEach(truncateAll);

async function setup() {
  const [clinic, other] = await makeClinics(2);
  const manager = await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id } });
  return { clinic, other, actorId: manager.userId };
}

describe("clinic settings", () => {
  it("saves the profile, keeps line breaks in paragraphs, and audits only what changed", async () => {
    const { clinic, other, actorId } = await setup();
    await updateClinicSettings(
      actorId,
      clinic.id,
      "profile",
      { nameAr: "  عيادة   النور ", nameEn: "", taglineAr: "ابتسامتك  أولاً", aboutAr: "سطر أول  \r\n\r\n\r\n\r\nسطر ثانٍ", aboutEn: " " },
      "203.0.113.9",
    );
    const s = await getClinicSettings(clinic.id);
    expect(s).toMatchObject({ nameAr: "عيادة النور", nameEn: null, taglineAr: "ابتسامتك أولاً", aboutAr: "سطر أول\n\nسطر ثانٍ", aboutEn: null });
    const log = await unscopedDb.auditLog.findFirstOrThrow({ where: { action: "clinic.settings_updated" } });
    expect(log).toMatchObject({ actorId, clinicId: clinic.id });
    expect(log.after).toMatchObject({ section: "profile", nameAr: "عيادة النور", taglineAr: "ابتسامتك أولاً" });
    expect(log.after).not.toHaveProperty("taglineEn");
    // The other clinic is untouched.
    expect((await getClinicSettings(other.id)).nameAr).toBe(other.nameAr);
  });

  it("saves nothing and logs nothing when nothing changed", async () => {
    const { clinic, actorId } = await setup();
    await updateClinicSettings(actorId, clinic.id, "booking", { defaultLocale: "ar", slotStepMinutes: "10", minLeadMinutes: "120", maxAdvanceDays: "30" }, null);
    expect(await unscopedDb.auditLog.count()).toBe(0);
  });

  it("normalises local phone numbers and https map links", async () => {
    const { clinic, actorId } = await setup();
    await updateClinicSettings(
      actorId,
      clinic.id,
      "contact",
      { phone: "٠١١ ٢٢٣ ٣٤٤٥", whatsappPhone: "0944 123 456", mapUrl: "https://maps.app.goo.gl/abc", openingHoursAr: "السبت – الخميس\nالجمعة: مغلق" },
      null,
    );
    expect(await getClinicSettings(clinic.id)).toMatchObject({
      phone: "+963112233445",
      whatsappPhone: "+963944123456",
      mapUrl: "https://maps.app.goo.gl/abc",
      openingHoursAr: "السبت – الخميس\nالجمعة: مغلق",
    });
  });

  it("refuses bad phones, links that are not https, and over-long texts, naming the field", async () => {
    const { clinic, actorId } = await setup();
    await expect(updateClinicSettings(actorId, clinic.id, "contact", { phone: "123" }, null)).rejects.toMatchObject({ code: "phone_invalid", field: "phone" });
    await expect(updateClinicSettings(actorId, clinic.id, "contact", { mapUrl: "http://maps.example.com" }, null)).rejects.toMatchObject({ code: "url_invalid", field: "mapUrl" });
    await expect(updateClinicSettings(actorId, clinic.id, "contact", { mapUrl: "javascript:alert(1)" }, null)).rejects.toMatchObject({ code: "url_invalid" });
    await expect(updateClinicSettings(actorId, clinic.id, "profile", { nameAr: "" }, null)).rejects.toMatchObject({ code: "name_missing", field: "nameAr" });
    await expect(updateClinicSettings(actorId, clinic.id, "profile", { nameAr: "ع", taglineEn: "x".repeat(121) }, null)).rejects.toMatchObject({ code: "text_too_long", field: "taglineEn" });
  });

  it("checks the booking rules and website figures", async () => {
    const { clinic, actorId } = await setup();
    const rules = { defaultLocale: "en", slotStepMinutes: "15", minLeadMinutes: "٦٠", maxAdvanceDays: "60" };
    await updateClinicSettings(actorId, clinic.id, "booking", rules, null);
    expect(await getClinicSettings(clinic.id)).toMatchObject({ defaultLocale: "en", slotStepMinutes: 15, minLeadMinutes: 60, maxAdvanceDays: 60 });
    await expect(updateClinicSettings(actorId, clinic.id, "booking", { ...rules, slotStepMinutes: "7" }, null)).rejects.toMatchObject({ code: "number_invalid", field: "slotStepMinutes" });
    await expect(updateClinicSettings(actorId, clinic.id, "booking", { ...rules, maxAdvanceDays: "181" }, null)).rejects.toMatchObject({ code: "number_invalid" });
    await expect(updateClinicSettings(actorId, clinic.id, "booking", { ...rules, minLeadMinutes: "-5" }, null)).rejects.toMatchObject({ code: "number_invalid" });
    await expect(updateClinicSettings(actorId, clinic.id, "booking", { ...rules, defaultLocale: "fr" }, null)).rejects.toMatchObject({ code: "invalid_input" });

    await updateClinicSettings(actorId, clinic.id, "website", { statsYears: "12", statsPatients: "15,000", privacyAr: "نص" }, null);
    expect(await getClinicSettings(clinic.id)).toMatchObject({ statsYears: 12, statsPatients: 15000, privacyAr: "نص", privacyEn: null });
    await updateClinicSettings(actorId, clinic.id, "website", { statsYears: "", statsPatients: "" }, null);
    expect(await getClinicSettings(clinic.id)).toMatchObject({ statsYears: null, statsPatients: null });
    await expect(updateClinicSettings(actorId, clinic.id, "website", { statsYears: "0" }, null)).rejects.toMatchObject({ code: "number_invalid" });
  });

  it("refuses an unknown section", async () => {
    const { clinic, actorId } = await setup();
    await expect(updateClinicSettings(actorId, clinic.id, "branding" as never, {}, null)).rejects.toMatchObject({ code: "invalid_input" });
  });
});

describe("demo seed texts", () => {
  it("fills DentaLine's empty texts from v1, and never overwrites a manager's edits", async () => {
    await seed(unscopedDb, { SEED_DEMO: "true" });
    const clinic = await unscopedDb.clinic.findUniqueOrThrow({ where: { slug: "dentaline" } });
    expect(clinic).toMatchObject(DEMO_PROFILE);
    await unscopedDb.clinic.update({ where: { id: clinic.id }, data: { taglineAr: "شعار جديد", aboutEn: null } });
    await seed(unscopedDb, { SEED_DEMO: "true" });
    const again = await unscopedDb.clinic.findUniqueOrThrow({ where: { id: clinic.id } });
    expect(again.taglineAr).toBe("شعار جديد");
    expect(again.aboutEn).toBe(DEMO_PROFILE.aboutEn);
  });
});
