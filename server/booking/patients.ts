import "server-only";
import { bestNameMatch, normalizeName } from "@/lib/names";
import type { BookingSource } from "@/generated/prisma/client";
import type { ScopedTransactionClient } from "@/server/db/client";

/**
 * Finds the patient a booking belongs to (same phone and a close enough name, v1's rule), or adds
 * one. One phone can belong to several family members, so a different name makes a new patient.
 */
export async function matchOrCreatePatient(
  db: Pick<ScopedTransactionClient, "patient">,
  data: { fullName: string; phone: string; preferredLocale: "ar" | "en"; source: BookingSource },
): Promise<{ id: string; created: boolean }> {
  const candidates = await db.patient.findMany({ where: { phone: data.phone }, orderBy: { createdAt: "asc" }, select: { id: true, fullName: true } });
  const match = bestNameMatch(candidates, data.fullName);
  if (match) return { id: match.id, created: false };
  const created = await db.patient.create({
    data: { fullName: data.fullName, normalizedName: normalizeName(data.fullName), phone: data.phone, preferredLocale: data.preferredLocale, source: data.source },
    select: { id: true },
  });
  return { id: created.id, created: true };
}
