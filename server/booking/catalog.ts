import "server-only";
import type { BookingType } from "@/generated/prisma/client";
import { BOOKING_TYPES } from "@/server/clinics/services";
import { scopedDb } from "@/server/db/client";

/** What the booking steps show about a doctor: public fields only. */
export type BookableDoctor = {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string | null;
  titleAr: string | null;
  titleEn: string | null;
  photoUrl: string | null;
  specialty: { nameAr: string; nameEn: string | null } | null;
  services: { bookingType: BookingType; durationMinutes: number; price: number | null }[];
};

/** The clinic's shown doctors who offer at least one booking type, in the manager's order. */
export async function bookableDoctors(clinicId: string): Promise<BookableDoctor[]> {
  const rows = await scopedDb(clinicId).doctor.findMany({
    where: { isActive: true, services: { some: { isActive: true } } },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      slug: true,
      nameAr: true,
      nameEn: true,
      titleAr: true,
      titleEn: true,
      photoUrl: true,
      specialties: { where: { isPrimary: true, specialty: { isActive: true } }, select: { specialty: { select: { nameAr: true, nameEn: true } } } },
      services: { where: { isActive: true }, select: { bookingType: true, durationMinutes: true, price: true } },
    },
  });
  return rows.map(({ specialties, services, ...d }) => ({
    ...d,
    specialty: specialties[0]?.specialty ?? null,
    services: [...services].sort((a, b) => BOOKING_TYPES.indexOf(a.bookingType) - BOOKING_TYPES.indexOf(b.bookingType)),
  }));
}
