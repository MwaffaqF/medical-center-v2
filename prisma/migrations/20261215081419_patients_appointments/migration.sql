-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('pending', 'confirmed', 'checked_in', 'completed', 'no_show', 'cancelled');

-- CreateEnum
CREATE TYPE "BookingSource" AS ENUM ('website', 'whatsapp', 'phone', 'walk_in');

-- CreateTable
CREATE TABLE "Patient" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "gender" "Gender",
    "dateOfBirth" TEXT,
    "preferredLocale" TEXT NOT NULL DEFAULT 'ar',
    "notes" TEXT,
    "source" "BookingSource" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Patient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Appointment" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "referenceCode" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "bookingType" "BookingType" NOT NULL,
    "startAt" TIMESTAMPTZ(3) NOT NULL,
    "endAt" TIMESTAMPTZ(3) NOT NULL,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'pending',
    "source" "BookingSource" NOT NULL,
    "priceSnapshot" INTEGER,
    "revisitFlag" BOOLEAN NOT NULL DEFAULT false,
    "isOverride" BOOLEAN NOT NULL DEFAULT false,
    "patientNote" TEXT,
    "internalNote" TEXT,
    "cancelReason" TEXT,
    "cancelledById" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "checkedInAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Patient_clinicId_phone_idx" ON "Patient"("clinicId", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "Patient_clinicId_id_key" ON "Patient"("clinicId", "id");

-- CreateIndex
CREATE INDEX "Appointment_doctorId_startAt_idx" ON "Appointment"("doctorId", "startAt");

-- CreateIndex
CREATE INDEX "Appointment_clinicId_startAt_idx" ON "Appointment"("clinicId", "startAt");

-- CreateIndex
CREATE INDEX "Appointment_patientId_idx" ON "Appointment"("patientId");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_clinicId_id_key" ON "Appointment"("clinicId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_clinicId_referenceCode_key" ON "Appointment"("clinicId", "referenceCode");

-- AddForeignKey
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_clinicId_patientId_fkey" FOREIGN KEY ("clinicId", "patientId") REFERENCES "Patient"("clinicId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_clinicId_doctorId_fkey" FOREIGN KEY ("clinicId", "doctorId") REFERENCES "Doctor"("clinicId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A row's clinic never changes.
CREATE TRIGGER "Patient_clinic_id_immutable" BEFORE UPDATE ON "Patient"
  FOR EACH ROW EXECUTE FUNCTION mc_clinic_id_immutable();
CREATE TRIGGER "Appointment_clinic_id_immutable" BEFORE UPDATE ON "Appointment"
  FOR EACH ROW EXECUTE FUNCTION mc_clinic_id_immutable();

-- Basic shape checks.
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_phone_e164" CHECK ("phone" ~ '^\+[1-9][0-9]{6,14}$');
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_text_lengths" CHECK (char_length("fullName") BETWEEN 1 AND 120 AND char_length(coalesce("notes", '')) <= 1000);
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_date_of_birth" CHECK ("dateOfBirth" IS NULL OR "dateOfBirth" ~ '^\d{4}-\d{2}-\d{2}$');
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_locale" CHECK ("preferredLocale" IN ('ar', 'en'));
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_times" CHECK ("startAt" < "endAt");
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_price" CHECK ("priceSnapshot" IS NULL OR "priceSnapshot" >= 0);

-- The double-booking guard: two blocking appointments of one doctor never overlap, unless one is
-- a marked override. Touching ends are fine ([start, end) ranges).
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_no_double_booking" EXCLUDE USING gist (
  "clinicId" WITH =,
  "doctorId" WITH =,
  tstzrange("startAt", "endAt") WITH &&
) WHERE ("status" IN ('pending', 'confirmed', 'checked_in') AND NOT "isOverride");
