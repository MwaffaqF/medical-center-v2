import { beforeEach, describe, expect, it } from "vitest";
import { createDoctor } from "@/server/clinics/doctors";
import { findClinicBySlug, findClinicDoctors } from "@/server/clinics/public";
import { getDoctorServices, listCurrencies, saveDoctorServices } from "@/server/clinics/services";
import { updateClinicSettings } from "@/server/clinics/settings";
import { scopedDb, unscopedDb } from "@/server/db/client";
import { truncateAll } from "@/tests/setup/db";
import { makeClinics } from "@/tests/setup/factories";

beforeEach(truncateAll);

async function setup() {
  const [clinic, other] = await makeClinics(2);
  const actor = (await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: clinic.id } })).userId;
  const otherActor = (await unscopedDb.clinicMember.findFirstOrThrow({ where: { clinicId: other.id } })).userId;
  const doctor = await createDoctor(actor, clinic.id, { raw: { nameAr: "د. رامي", slug: "rami" }, specialtyIds: [], languages: [] }, null);
  return { clinic, other, actor, otherActor, doctor };
}

const prices = (visit: string, revisit = "", session = "") => ({
  "visit.active": "on",
  "visit.minutes": "30",
  "visit.price": visit,
  "revisit.active": "on",
  "revisit.minutes": "٢٠",
  "revisit.price": revisit,
  "session.minutes": "60",
  "session.price": session,
});

const rules = { defaultLocale: "ar", slotStepMinutes: "10", minLeadMinutes: "120", maxAdvanceDays: "30" };

describe("currencies", () => {
  it("SYP comes first, then USD; new clinics price in SYP", async () => {
    const { clinic } = await setup();
    expect((await listCurrencies()).map((c) => [c.code, c.decimals])).toEqual([
      ["SYP", 0],
      ["USD", 2],
    ]);
    expect((await findClinicBySlug(clinic.slug))?.currency.code).toBe("SYP");
  });

  it("scoped code may read currencies but never change them", async () => {
    const { clinic } = await setup();
    const db = scopedDb(clinic.id) as unknown as { currency: { findMany: () => Promise<unknown[]>; update: (a: unknown) => Promise<unknown> } };
    expect(await db.currency.findMany()).toHaveLength(2);
    await expect(Promise.resolve().then(() => db.currency.update({ where: { code: "SYP" }, data: { decimals: 3 } }))).rejects.toThrow(/read-only|not supported|scopedDb/i);
    expect((await unscopedDb.currency.findUniqueOrThrow({ where: { code: "SYP" } })).decimals).toBe(0);
  });
});

describe("booking types and prices", () => {
  it("a new doctor gets v1's default lengths, with no prices", async () => {
    const { clinic, doctor } = await setup();
    expect(await getDoctorServices(clinic.id, doctor)).toEqual([
      { bookingType: "visit", durationMinutes: 30, price: null, isActive: true },
      { bookingType: "revisit", durationMinutes: 20, price: null, isActive: true },
      { bookingType: "session", durationMinutes: 60, price: null, isActive: false },
    ]);
  });

  it("saves lengths and prices typed with Arabic digits and commas", async () => {
    const { clinic, actor, doctor } = await setup();
    await saveDoctorServices(actor, clinic.id, doctor, prices("١٬٥٠٠", "1,000"), null);
    expect(await getDoctorServices(clinic.id, doctor)).toEqual([
      { bookingType: "visit", durationMinutes: 30, price: 1500, isActive: true },
      { bookingType: "revisit", durationMinutes: 20, price: 1000, isActive: true },
      { bookingType: "session", durationMinutes: 60, price: null, isActive: false },
    ]);
    // Saving the same again is not a change.
    await saveDoctorServices(actor, clinic.id, doctor, prices("1500", "1000"), null);
    expect(await unscopedDb.auditLog.count({ where: { action: "doctor.services_updated" } })).toBe(1);
  });

  it("refuses bad lengths and prices", async () => {
    const { clinic, actor, doctor } = await setup();
    await expect(saveDoctorServices(actor, clinic.id, doctor, { ...prices(""), "visit.minutes": "3" }, null)).rejects.toMatchObject({ code: "duration_invalid", field: "visit.minutes" });
    await expect(saveDoctorServices(actor, clinic.id, doctor, { ...prices(""), "session.minutes": "" }, null)).rejects.toMatchObject({ field: "session.minutes" });
    await expect(saveDoctorServices(actor, clinic.id, doctor, prices("-5"), null)).rejects.toMatchObject({ code: "price_invalid", field: "visit.price" });
    await expect(saveDoctorServices(actor, clinic.id, doctor, prices("12.5"), null)).rejects.toMatchObject({ code: "price_invalid" });
  });

  it("changing the currency keeps the typed numbers", async () => {
    const { clinic, actor, doctor } = await setup();
    await saveDoctorServices(actor, clinic.id, doctor, prices("300"), null);
    await updateClinicSettings(actor, clinic.id, "booking", { ...rules, currencyCode: "USD" }, null);
    expect((await getDoctorServices(clinic.id, doctor))[0].price).toBe(30000);
    await saveDoctorServices(actor, clinic.id, doctor, prices("12.5"), null);
    expect((await getDoctorServices(clinic.id, doctor))[0].price).toBe(1250);
    await expect(updateClinicSettings(actor, clinic.id, "booking", { ...rules, currencyCode: "EUR" }, null)).rejects.toMatchObject({ field: "currencyCode" });
    // Left out of the form: unchanged.
    await updateClinicSettings(actor, clinic.id, "booking", { ...rules, slotStepMinutes: "15" }, null);
    expect((await findClinicBySlug(clinic.slug))?.currency.code).toBe("USD");
  });

  it("the website shows the visit price only when it is offered and priced", async () => {
    const { clinic, actor, doctor } = await setup();
    expect((await findClinicDoctors(clinic.id))[0].visitPrice).toBeNull();
    await saveDoctorServices(actor, clinic.id, doctor, prices("300"), null);
    expect((await findClinicDoctors(clinic.id))[0].visitPrice).toBe(300);
    await saveDoctorServices(actor, clinic.id, doctor, { ...prices("300"), "visit.active": "" }, null);
    expect((await findClinicDoctors(clinic.id))[0].visitPrice).toBeNull();
  });

  it("never touches another clinic's doctor, and only managers save", async () => {
    const { clinic, other, actor, otherActor, doctor } = await setup();
    await expect(saveDoctorServices(otherActor, other.id, doctor, prices("1"), null)).rejects.toMatchObject({ code: "not_found" });
    await expect(saveDoctorServices(otherActor, clinic.id, doctor, prices("1"), null)).rejects.toMatchObject({ code: "forbidden" });
    await expect(getDoctorServices(other.id, doctor)).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ price: null })]));
    expect(await scopedDb(other.id).doctorService.count()).toBe(0);
    expect(actor).toBeTruthy();
  });

  it("the database refuses a length out of range or a negative price", async () => {
    const { clinic, doctor } = await setup();
    await expect(unscopedDb.doctorService.update({ where: { doctorId_bookingType: { doctorId: doctor, bookingType: "visit" } }, data: { durationMinutes: 2 } })).rejects.toThrow();
    await expect(unscopedDb.doctorService.update({ where: { doctorId_bookingType: { doctorId: doctor, bookingType: "visit" } }, data: { price: -1 } })).rejects.toThrow();
    expect(clinic).toBeTruthy();
  });
});
