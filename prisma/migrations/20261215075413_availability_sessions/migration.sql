-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('open', 'closed');

-- CreateTable
CREATE TABLE "AvailabilitySession" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "startMinutes" INTEGER NOT NULL,
    "endMinutes" INTEGER NOT NULL,
    "status" "SessionStatus" NOT NULL DEFAULT 'open',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AvailabilitySession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AvailabilitySession_clinicId_date_idx" ON "AvailabilitySession"("clinicId", "date");

-- CreateIndex
CREATE INDEX "AvailabilitySession_doctorId_date_idx" ON "AvailabilitySession"("doctorId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "AvailabilitySession_clinicId_id_key" ON "AvailabilitySession"("clinicId", "id");

-- AddForeignKey
ALTER TABLE "AvailabilitySession" ADD CONSTRAINT "AvailabilitySession_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AvailabilitySession" ADD CONSTRAINT "AvailabilitySession_clinicId_doctorId_fkey" FOREIGN KEY ("clinicId", "doctorId") REFERENCES "Doctor"("clinicId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- A session never changes clinic (same guard as the other clinic tables).
CREATE TRIGGER "AvailabilitySession_clinic_id_immutable" BEFORE UPDATE OF "clinicId" ON "AvailabilitySession"
  FOR EACH ROW EXECUTE FUNCTION mc_clinic_id_immutable();

-- Real dates, times inside one day, and the start before the end.
ALTER TABLE "AvailabilitySession" ADD CONSTRAINT "AvailabilitySession_date_format" CHECK ("date" ~ '^\d{4}-\d{2}-\d{2}$');
ALTER TABLE "AvailabilitySession" ADD CONSTRAINT "AvailabilitySession_times" CHECK ("startMinutes" >= 0 AND "startMinutes" < "endMinutes" AND "endMinutes" <= 1440);
ALTER TABLE "AvailabilitySession" ADD CONSTRAINT "AvailabilitySession_note_length" CHECK ("note" IS NULL OR length("note") <= 300);

-- One doctor never has two overlapping sessions on a date (touching ends are fine).
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "AvailabilitySession" ADD CONSTRAINT "AvailabilitySession_no_overlap"
  EXCLUDE USING gist ("doctorId" WITH =, "date" WITH =, int4range("startMinutes", "endMinutes") WITH &&);
