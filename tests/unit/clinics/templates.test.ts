import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_TEMPLATES, TEMPLATE_KEYS, renderTemplate, unknownPlaceholders, whatsappMessageUrl } from "@/lib/message-templates";
import { createClinic } from "@/server/admin/clinics";
import { listTemplates, resetTemplate, saveTemplate } from "@/server/clinics/templates";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics } from "@/tests/setup/factories";

beforeEach(truncateAll);

async function setup() {
  const [clinic, other] = await makeClinics(2);
  const actor = (await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id } })).userId;
  const otherActor = (await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: other.id } })).userId;
  return { clinic, other, actor, otherActor };
}

describe("rendering", () => {
  it("fills placeholders, drops empty ones and tidies spaces", () => {
    expect(renderTemplate("Hello {patient_name}, see {doctor_name} {specialty} at {time}.", { patient_name: "Ahmad", doctor_name: "Dr. Rami", time: "10:30" })).toBe(
      "Hello Ahmad, see Dr. Rami at 10:30.",
    );
    // Unknown names stay visible, so a typo is noticed.
    expect(renderTemplate("Hi {doctor}", { doctor_name: "x" })).toBe("Hi {doctor}");
  });

  it("finds unknown placeholders and builds a WhatsApp link", () => {
    expect(unknownPlaceholders("{patient_name} {doctor} {doctor} {map_url}")).toEqual(["doctor"]);
    for (const key of TEMPLATE_KEYS) {
      expect(unknownPlaceholders(DEFAULT_TEMPLATES[key].ar), key).toEqual([]);
      expect(unknownPlaceholders(DEFAULT_TEMPLATES[key].en), key).toEqual([]);
    }
    expect(whatsappMessageUrl("+963944123456", "مرحباً & hi")).toBe(`https://wa.me/963944123456?text=${encodeURIComponent("مرحباً & hi")}`);
  });
});

describe("clinic templates", () => {
  it("a new clinic starts with v1's five templates", async () => {
    const owner = await unscopedDb.user.create({ data: { email: "admin@example.test", name: "Owner", passwordHash: "x", platformRole: "admin", mustChangePassword: false } });
    const { clinicId } = await createClinic(owner.id, { nameAr: "عيادة", nameEn: "", slug: "new-clinic", managerName: "Sara", managerEmail: "sara@example.test" }, null);
    expect(await scopedDb(clinicId).messageTemplate.count()).toBe(5);
    const list = await listTemplates(clinicId);
    expect(list.map((t) => t.key)).toEqual([...TEMPLATE_KEYS]);
    expect(list.every((t) => t.isDefault)).toBe(true);
  });

  it("saves an edit, refuses empty text and unknown placeholders, and restores the original", async () => {
    const { clinic, actor } = await setup();
    await saveTemplate(actor, clinic.id, "reminder", { bodyAr: "تذكير {patient_name}", bodyEn: "Reminder {patient_name}" }, null);
    expect((await listTemplates(clinic.id))[1]).toEqual({ key: "reminder", bodyAr: "تذكير {patient_name}", bodyEn: "Reminder {patient_name}", isDefault: false });
    await expect(saveTemplate(actor, clinic.id, "reminder", { bodyAr: " ", bodyEn: "x" }, null)).rejects.toMatchObject({ code: "template_empty", field: "bodyAr" });
    await expect(saveTemplate(actor, clinic.id, "reminder", { bodyAr: "x", bodyEn: "Hi {doctor}" }, null)).rejects.toMatchObject({ code: "placeholder_unknown", field: "bodyEn" });
    await expect(saveTemplate(actor, clinic.id, "reminder", { bodyAr: "x".repeat(1001), bodyEn: "x" }, null)).rejects.toMatchObject({ code: "text_too_long" });
    await expect(saveTemplate(actor, clinic.id, "welcome", { bodyAr: "x", bodyEn: "x" }, null)).rejects.toMatchObject({ code: "not_found" });
    await resetTemplate(actor, clinic.id, "reminder", null);
    expect((await listTemplates(clinic.id))[1]).toMatchObject({ bodyAr: DEFAULT_TEMPLATES.reminder.ar, isDefault: true });
    expect(await unscopedDb.auditLog.count({ where: { action: { in: ["template.updated", "template.reset"] } } })).toBe(2);
  });

  it("one clinic's wording never reaches another, and only managers edit", async () => {
    const { clinic, other, actor, otherActor } = await setup();
    await saveTemplate(actor, clinic.id, "cancelled", { bodyAr: "أُلغي", bodyEn: "Cancelled" }, null);
    expect((await listTemplates(other.id))[3].isDefault).toBe(true);
    await expect(saveTemplate(otherActor, clinic.id, "cancelled", { bodyAr: "x", bodyEn: "x" }, null)).rejects.toMatchObject({ code: "forbidden" });
    const row = await unscopedDb.messageTemplate.findFirstOrThrow({ where: { clinicId: clinic.id } });
    await expect(unscopedDb.$executeRaw`UPDATE "MessageTemplate" SET "clinicId" = ${other.id} WHERE id = ${row.id}`).rejects.toThrow();
  });
});
