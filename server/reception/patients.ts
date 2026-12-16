import "server-only";
import { nameSimilarity, normalizeName } from "@/lib/names";
import { normalizePhone } from "@/lib/phone";
import { toLatinDigits } from "@/lib/digits";
import { audit } from "@/server/audit/audit";
import { assertManager } from "@/server/clinics/staff";
import { scopedDb, unscopedDb, type ScopedTransactionClient } from "@/server/db/client";
import { ReceptionError } from "./errors";

/**
 * Patients (Plan 5, Slice 3): search, the patient page, administrative details, likely duplicates
 * and merging. Patients hold no medical data: names, phone, language and administrative notes only.
 */

const NAME_MAX = 120;
const NOTES_MAX = 2000;
/** Names this alike on one phone, or the same name on two phones, are shown as possible duplicates. */
const DUPLICATE_SIMILARITY = 0.6;

export type PatientRow = { id: string; fullName: string; phone: string; appointments: number; lastVisit: Date | null };

/** Search by phone digits or by name (Arabic letter forms unified). Empty query: the newest patients. */
export async function searchPatients(clinicId: string, query: string, limit = 50): Promise<PatientRow[]> {
  const q = query.trim().slice(0, 100);
  const digits = toLatinDigits(q).replace(/\D/g, "");
  const name = normalizeName(q);
  // Local numbers start with 0; stored numbers are +963…, so search without the leading 0.
  const phoneDigits = digits.replace(/^0+/, "");
  const where = !q
    ? {}
    : digits.length >= 3 && digits.length >= q.replace(/\s/g, "").length - 1
      ? { phone: { contains: phoneDigits } }
      : name
        ? { normalizedName: { contains: name } }
        : { id: "-" };
  const rows = await scopedDb(clinicId).patient.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    take: limit,
    select: {
      id: true,
      fullName: true,
      phone: true,
      _count: { select: { appointments: true } },
      appointments: { orderBy: { startAt: "desc" }, take: 1, select: { startAt: true } },
    },
  });
  return rows.map((r) => ({ id: r.id, fullName: r.fullName, phone: r.phone, appointments: r._count.appointments, lastVisit: r.appointments[0]?.startAt ?? null }));
}

/** The patient page: details, appointments, call-back requests and possible duplicates. Null if not this clinic's. */
export async function patientDetail(clinicId: string, patientId: string) {
  const db = scopedDb(clinicId);
  const patient = await db.patient.findFirst({
    where: { id: patientId },
    select: {
      id: true,
      fullName: true,
      normalizedName: true,
      phone: true,
      preferredLocale: true,
      notes: true,
      source: true,
      createdAt: true,
      appointments: {
        orderBy: { startAt: "desc" },
        take: 100,
        select: { id: true, referenceCode: true, startAt: true, status: true, bookingType: true, doctor: { select: { nameAr: true, nameEn: true } } },
      },
      requests: {
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id: true, referenceCode: true, createdAt: true, status: true, bookingType: true, doctor: { select: { nameAr: true, nameEn: true } } },
      },
    },
  });
  if (!patient) return null;
  const candidates = await db.patient.findMany({
    where: { id: { not: patientId }, OR: [{ phone: patient.phone }, { normalizedName: patient.normalizedName }] },
    take: 20,
    select: { id: true, fullName: true, phone: true, _count: { select: { appointments: true } } },
  });
  const duplicates = candidates
    .filter((c) => c.phone !== patient.phone || nameSimilarity(c.fullName, patient.fullName) >= DUPLICATE_SIMILARITY)
    .map((c) => ({ id: c.id, fullName: c.fullName, phone: c.phone, appointments: c._count.appointments, samePhone: c.phone === patient.phone }));
  const family = candidates.filter((c) => c.phone === patient.phone && !duplicates.some((d) => d.id === c.id)).map((c) => ({ id: c.id, fullName: c.fullName }));
  return { ...patient, duplicates, family };
}

export type PatientDetail = NonNullable<Awaited<ReturnType<typeof patientDetail>>>;

/** Reception corrects a patient's name, phone, language or administrative notes. */
export async function updatePatient(
  actorId: string,
  clinicId: string,
  patientId: string,
  raw: { fullName?: string; phone?: string; preferredLocale?: string; notes?: string },
  ip: string | null = null,
): Promise<void> {
  const db = scopedDb(clinicId);
  const before = await db.patient.findFirst({ where: { id: patientId }, select: { fullName: true, phone: true, preferredLocale: true, notes: true } });
  if (!before) throw new ReceptionError("not_found");
  const fullName = (raw.fullName ?? "").replace(/\s+/g, " ").trim();
  if (fullName.length < 2 || fullName.length > NAME_MAX || !/\p{L}/u.test(fullName)) throw new ReceptionError("name_missing");
  const { countryCode } = await unscopedDb.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { countryCode: true } });
  const phone = normalizePhone(raw.phone ?? "", countryCode);
  if (!phone) throw new ReceptionError("phone_invalid");
  const notes = (raw.notes ?? "").replace(/\r\n?/g, "\n").trim();
  if (notes.length > NOTES_MAX) throw new ReceptionError("text_too_long");
  const after = { fullName, phone, preferredLocale: raw.preferredLocale === "en" ? "en" : "ar", notes: notes || null };
  const changed = (Object.keys(after) as (keyof typeof after)[]).filter((k) => before[k] !== after[k]);
  if (changed.length === 0) return;
  await db.patient.updateMany({ where: { id: patientId }, data: { ...after, normalizedName: normalizeName(fullName) } });
  await audit({
    actorId,
    clinicId,
    action: "patient.updated",
    targetType: "Patient",
    targetId: patientId,
    before: Object.fromEntries(changed.map((k) => [k, before[k]])),
    after: Object.fromEntries(changed.map((k) => [k, after[k]])),
    ip,
  });
}

/**
 * Managers merge a duplicate into the patient kept: the duplicate's appointments and call-back
 * requests move over, its notes are added to the kept patient's, and the duplicate is deleted.
 */
export async function mergePatients(actorId: string, clinicId: string, keepId: string, removeId: string, ip: string | null = null): Promise<void> {
  await assertManager(actorId, clinicId);
  if (keepId === removeId) throw new ReceptionError("invalid_input");
  const moved = await scopedDb(clinicId).$transaction(async (tx: ScopedTransactionClient) => {
    const [keep, remove] = await Promise.all([
      tx.patient.findFirst({ where: { id: keepId }, select: { id: true, notes: true } }),
      tx.patient.findFirst({ where: { id: removeId }, select: { id: true, fullName: true, phone: true, notes: true, preferredLocale: true, source: true, createdAt: true } }),
    ]);
    if (!keep || !remove) throw new ReceptionError("not_found");
    const appointments = await tx.appointment.updateMany({ where: { patientId: removeId }, data: { patientId: keepId } });
    const requests = await tx.bookingRequest.updateMany({ where: { patientId: removeId }, data: { patientId: keepId } });
    const notes = [keep.notes, remove.notes].filter(Boolean).join("\n\n").slice(0, NOTES_MAX) || null;
    if (notes !== keep.notes) await tx.patient.updateMany({ where: { id: keepId }, data: { notes } });
    await tx.patient.deleteMany({ where: { id: removeId } });
    return { remove, appointments: appointments.count, requests: requests.count };
  });
  await audit({
    actorId,
    clinicId,
    action: "patient.merged",
    targetType: "Patient",
    targetId: keepId,
    before: { removed: { ...moved.remove, createdAt: moved.remove.createdAt.toISOString() } },
    after: { appointmentsMoved: moved.appointments, requestsMoved: moved.requests },
    ip,
  });
}
